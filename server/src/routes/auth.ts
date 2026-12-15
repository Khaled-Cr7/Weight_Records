import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { passwordFingerprint, signResetToken, signToken, verifyResetToken } from "../lib/token.js";
import { checkCode, codeProblem, CooldownError, issueCode } from "../lib/emailCodes.js";
import { sendPasswordResetEmail, sendVerificationEmail } from "../lib/mailer.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

// What the app is allowed to see about a user (never the password hash)
export const userSelect = {
  id: true,
  username: true,
  email: true,
  displayName: true,
  avatarKey: true,
  bannerKey: true,
  bio: true,
  emailVerifiedAt: true,
  passwordChangedAt: true,
  createdAt: true,
  settings: {
    select: { weightUnit: true, defaultRestSeconds: true, weeklyWorkoutGoal: true },
  },
} satisfies Prisma.UserSelect;

// Shapes a user row for the app: a yes/no instead of the dates
export function publicUser<T extends { emailVerifiedAt: Date | null; passwordChangedAt: Date | null }>(user: T) {
  const { emailVerifiedAt, passwordChangedAt: _passwordChangedAt, ...rest } = user;
  return { ...rest, emailVerified: emailVerifiedAt !== null };
}

const email = z.string().trim().toLowerCase().max(255).pipe(z.email());

export const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

const registerSchema = z.object({
  email,
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username must be at most 30 characters")
    .regex(/^[A-Za-z0-9_]+$/, "Username can only contain letters, numbers and _"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});

const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

// Slows down password guessing: 20 failed attempts per 15 minutes per IP
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});

// Used when the email doesn't exist, so a wrong email takes as long as a wrong password
const dummyHash = await hashPassword("not-a-real-password");

// Slows down code requests: 20 per hour per IP (each user also has a 60 second wait between codes)
const mailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many code requests. Please try again later." },
});

// Creates a code and emails it. Returns false if no email went out (too soon after the last one, or the mail service failed).
async function sendCode(userId: string, to: string, purpose: "VERIFY_EMAIL" | "RESET_PASSWORD"): Promise<boolean> {
  try {
    const code = await issueCode(userId, purpose);
    if (purpose === "VERIFY_EMAIL") await sendVerificationEmail(to, code);
    else await sendPasswordResetEmail(to, code);
    return true;
  } catch (error) {
    if (!(error instanceof CooldownError)) console.error(`Sending the ${purpose} email failed:`, error);
    return false;
  }
}

// POST /api/auth/register
router.post("/register", authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  const { email, password } = parsed.data;
  const displayName = parsed.data.username;
  const username = displayName.toLowerCase(); // usernames are not case sensitive

  try {
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true },
    });
    if (existing) {
      res.status(409).json({
        error: existing.email === email ? "Email is already registered" : "Username is already taken",
      });
      return;
    }

    const user = await prisma.user.create({
      data: {
        email,
        username,
        displayName,
        passwordHash: await hashPassword(password),
        settings: { create: {} }, // default settings row
      },
      select: userSelect,
    });

    const emailSent = await sendCode(user.id, user.email, "VERIFY_EMAIL");
    res.status(201).json({ token: signToken(user.id), user: publicUser(user), emailSent });
  } catch (error) {
    // Two people registering the same email/username at the same moment
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      res.status(409).json({ error: "Email or username is already in use" });
      return;
    }
    console.error("POST /api/auth/register failed:", error);
    res.status(500).json({ error: "Could not create the account" });
  }
});

// POST /api/auth/login
router.post("/login", authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid email and password" });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    const passwordOk = await verifyPassword(user?.passwordHash ?? dummyHash, parsed.data.password);

    if (!user || !passwordOk) {
      res.status(401).json({ error: "Incorrect email or password" });
      return;
    }

    const safeUser = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: userSelect,
    });
    // Signing in to an account that is not verified yet sends a fresh code (if one wasn't just sent)
    if (!safeUser.emailVerifiedAt) await sendCode(user.id, user.email, "VERIFY_EMAIL");
    res.json({ token: signToken(user.id), user: publicUser(safeUser) });
  } catch (error) {
    console.error("POST /api/auth/login failed:", error);
    res.status(500).json({ error: "Could not sign in" });
  }
});

// GET /api/auth/me  -> the signed-in user (used when the app starts)
router.get("/me", requireAuth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: userSelect,
    });

    // The account no longer exists, or the password was changed after this token was issued
    if (!user || (user.passwordChangedAt && (req.tokenIssuedAt ?? 0) < Math.floor(user.passwordChangedAt.getTime() / 1000))) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }

    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error("GET /api/auth/me failed:", error);
    res.status(500).json({ error: "Could not load the account" });
  }
});

const codeField = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code");

// POST /api/auth/verify-email/send  -> email a new verification code to the signed-in user
router.post("/verify-email/send", requireAuth, mailLimiter, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId }, select: { id: true, email: true, emailVerifiedAt: true } });
    if (!user) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }
    if (user.emailVerifiedAt) {
      res.json({ ok: true, alreadyVerified: true });
      return;
    }

    try {
      const code = await issueCode(user.id, "VERIFY_EMAIL");
      await sendVerificationEmail(user.email, code);
    } catch (error) {
      if (error instanceof CooldownError) {
        res.status(429).json({ error: error.message, retryAfterSeconds: error.retryAfterSeconds });
        return;
      }
      console.error("Sending the verification email failed:", error);
      res.status(502).json({ error: "Couldn't send the email. Try again in a moment." });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/auth/verify-email/send failed:", error);
    res.status(500).json({ error: "Could not send the code" });
  }
});

// POST /api/auth/verify-email  { code }
router.post("/verify-email", requireAuth, authLimiter, async (req, res) => {
  const parsed = z.object({ code: codeField }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Enter the 6-digit code" });
    return;
  }

  try {
    const userId = req.userId as string;
    const current = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
    if (!current) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }

    if (!current.emailVerifiedAt) {
      const result = await checkCode(userId, "VERIFY_EMAIL", parsed.data.code);
      if (result !== "ok") {
        res.status(400).json({ error: codeProblem(result) });
        return;
      }
      await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    }

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: userSelect });
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error("POST /api/auth/verify-email failed:", error);
    res.status(500).json({ error: "Could not verify the email" });
  }
});

// POST /api/auth/forgot-password  { email }  -> always answers ok, so nobody can find out which emails have accounts
router.post("/forgot-password", mailLimiter, async (req, res) => {
  const parsed = z.object({ email }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid email address" });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, email: true } });
    if (user) await sendCode(user.id, user.email, "RESET_PASSWORD");
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/auth/forgot-password failed:", error);
    res.status(500).json({ error: "Could not send the code" });
  }
});

// POST /api/auth/verify-reset-code  { email, code }  -> { resetToken } (needed to choose the new password)
router.post("/verify-reset-code", authLimiter, async (req, res) => {
  const parsed = z.object({ email, code: codeField }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, passwordHash: true } });
    if (!user) {
      res.status(400).json({ error: codeProblem("invalid") });
      return;
    }

    const result = await checkCode(user.id, "RESET_PASSWORD", parsed.data.code);
    if (result !== "ok") {
      res.status(400).json({ error: codeProblem(result) });
      return;
    }

    res.json({ resetToken: signResetToken(user.id, user.passwordHash) });
  } catch (error) {
    console.error("POST /api/auth/verify-reset-code failed:", error);
    res.status(500).json({ error: "Could not check the code" });
  }
});

// POST /api/auth/reset-password  { resetToken, password }
router.post("/reset-password", authLimiter, async (req, res) => {
  const parsed = z
    .object({ resetToken: z.string().min(10).max(2000), password: registerSchema.shape.password })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  try {
    const expired = "This reset has expired. Please start again.";
    const reset = verifyResetToken(parsed.data.resetToken);
    const user = reset
      ? await prisma.user.findUnique({ where: { id: reset.userId }, select: { id: true, passwordHash: true, emailVerifiedAt: true } })
      : null;
    if (!reset || !user || passwordFingerprint(user.passwordHash) !== reset.fingerprint) {
      res.status(400).json({ error: expired });
      return;
    }

    if (await verifyPassword(user.passwordHash, parsed.data.password)) {
      res.status(400).json({ error: "Your new password can't be the same as your current one." });
      return;
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(parsed.data.password),
          passwordChangedAt: new Date(),
          // Getting the code in their inbox also proves the email address is theirs
          ...(user.emailVerifiedAt ? {} : { emailVerifiedAt: new Date() }),
        },
      }),
      prisma.emailCode.deleteMany({ where: { userId: user.id } }),
    ]);
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/auth/reset-password failed:", error);
    res.status(500).json({ error: "Could not reset the password" });
  }
});

export default router;