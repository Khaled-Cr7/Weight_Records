import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signToken } from "../lib/token.js";
import { checkCode, codeProblem, CooldownError, issueCode } from "../lib/emailCodes.js";
import { sendChangeEmailCode } from "../lib/mailer.js";
import { passwordField, publicUser, userSelect } from "./auth.js";

const router = Router();

// Password checks here can be guessed at, so they are limited like sign-in
const sensitiveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});

const settingsSelect = { weightUnit: true, defaultRestSeconds: true, weeklyWorkoutGoal: true } as const;

async function settingsOf(userId: string) {
  return prisma.userSettings.upsert({ where: { userId }, create: { userId }, update: {}, select: settingsSelect });
}

// Checks the user's current password. Answers 400 and returns false when it is wrong.
async function passwordOk(userId: string, password: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  return !!user && (await verifyPassword(user.passwordHash, password));
}

// GET /api/settings
router.get("/", async (req, res) => {
  try {
    res.json({ settings: await settingsOf(req.userId as string) });
  } catch (error) {
    console.error("GET /api/settings failed:", error);
    res.status(500).json({ error: "Could not load your settings" });
  }
});

const settingsSchema = z.object({
  weightUnit: z.enum(["KG", "LB"]).optional(),
  defaultRestSeconds: z.number().int().min(0).max(600, "Rest can be at most 10 minutes").optional(),
  weeklyWorkoutGoal: z.number().int().min(1, "Aim for at least 1 workout a week").max(7, "At most 7 workouts a week").optional(),
});

// PATCH /api/settings  { weightUnit?, defaultRestSeconds?, weeklyWorkoutGoal? }
router.patch("/", async (req, res) => {
  const parsed = settingsSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const userId = req.userId as string;
    const settings = await prisma.userSettings.upsert({
      where: { userId },
      create: { userId, ...parsed.data },
      update: parsed.data,
      select: settingsSelect,
    });
    res.json({ settings });
  } catch (error) {
    console.error("PATCH /api/settings failed:", error);
    res.status(500).json({ error: "Could not save your settings" });
  }
});

// POST /api/settings/password  { currentPassword, newPassword }  -> { token }
// Other devices are signed out; this device gets a fresh token.
router.post("/password", sensitiveLimiter, async (req, res) => {
  const parsed = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordField }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const userId = req.userId as string;
    const { currentPassword, newPassword } = parsed.data;
    if (!(await passwordOk(userId, currentPassword))) {
      res.status(400).json({ error: "Your current password isn't right" });
      return;
    }
    if (currentPassword === newPassword) {
      res.status(400).json({ error: "Your new password can't be the same as your current one." });
      return;
    }
    // Whole seconds, so the new token (issued in this same second) still counts as newer
    const changedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword), passwordChangedAt: changedAt } }),
      prisma.emailCode.deleteMany({ where: { userId, purpose: "RESET_PASSWORD" } }),
    ]);
    res.json({ token: signToken(userId) });
  } catch (error) {
    console.error("POST /api/settings/password failed:", error);
    res.status(500).json({ error: "Could not change the password" });
  }
});

const newEmailField = z.string().trim().toLowerCase().max(255).pipe(z.email("Enter a valid email address"));

// POST /api/settings/email/send  { newEmail, password }  -> emails a code to the new address
router.post("/email/send", sensitiveLimiter, async (req, res) => {
  const parsed = z.object({ newEmail: newEmailField, password: z.string().min(1).max(128) }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const userId = req.userId as string;
    const { newEmail, password } = parsed.data;
    if (!(await passwordOk(userId, password))) {
      res.status(400).json({ error: "Your password isn't right" });
      return;
    }
    const taken = await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } });
    if (taken) {
      res.status(409).json({ error: taken.id === userId ? "That is already your email address" : "That email is already registered" });
      return;
    }
    try {
      const code = await issueCode(userId, "CHANGE_EMAIL", newEmail);
      await sendChangeEmailCode(newEmail, code);
    } catch (error) {
      if (error instanceof CooldownError) {
        res.status(429).json({ error: error.message, retryAfterSeconds: error.retryAfterSeconds });
        return;
      }
      console.error("Sending the change-email code failed:", error);
      res.status(502).json({ error: "Couldn't send the email. Try again in a moment." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/settings/email/send failed:", error);
    res.status(500).json({ error: "Could not send the code" });
  }
});

// POST /api/settings/email  { newEmail, code }  -> { user }
router.post("/email", sensitiveLimiter, async (req, res) => {
  const parsed = z
    .object({ newEmail: newEmailField, code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") })
    .safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const userId = req.userId as string;
    const { newEmail, code } = parsed.data;
    const result = await checkCode(userId, "CHANGE_EMAIL", code, newEmail);
    if (result !== "ok") {
      res.status(400).json({ error: codeProblem(result) });
      return;
    }
    if (await prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } })) {
      res.status(409).json({ error: "That email is already registered" });
      return;
    }
    // Getting the code at the new address proves it is theirs
    const user = await prisma.user.update({ where: { id: userId }, data: { email: newEmail, emailVerifiedAt: new Date() }, select: userSelect });
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error("POST /api/settings/email failed:", error);
    res.status(500).json({ error: "Could not change the email" });
  }
});

// POST /api/settings/account/delete  { password }  -> deletes the account and everything that belongs to it
router.post("/account/delete", sensitiveLimiter, async (req, res) => {
  const parsed = z.object({ password: z.string().min(1).max(128) }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Enter your password" });
    return;
  }
  try {
    const userId = req.userId as string;
    if (!(await passwordOk(userId, parsed.data.password))) {
      res.status(400).json({ error: "Your password isn't right" });
      return;
    }
    await prisma.user.delete({ where: { id: userId } });
    res.json({ deleted: true });
  } catch (error) {
    console.error("POST /api/settings/account/delete failed:", error);
    res.status(500).json({ error: "Could not delete the account" });
  }
});

export default router;
