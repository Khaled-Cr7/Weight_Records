import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { EmailCodePurpose } from "../../generated/prisma/client.js";
import { prisma } from "./prisma.js";

export const CODE_LIFETIME_MINUTES = 15;
export const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;

// `bound` ties the code to one value (the new address for CHANGE_EMAIL), so it only works for that value
function hashCode(userId: string, purpose: EmailCodePurpose, code: string, bound = ""): string {
  const text = bound ? `${userId}:${purpose}:${code}:${bound}` : `${userId}:${purpose}:${code}`;
  return createHmac("sha256", process.env.JWT_SECRET as string).update(text).digest("hex");
}

export class CooldownError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`Please wait ${retryAfterSeconds} seconds before asking for another code`);
  }
}

// Creates a new 6-digit code (replacing any older one) and returns it so it can be emailed.
// Throws CooldownError if a code was sent less than a minute ago.
export async function issueCode(userId: string, purpose: EmailCodePurpose, bound = ""): Promise<string> {
  const current = await prisma.emailCode.findUnique({ where: { userId_purpose: { userId, purpose } }, select: { createdAt: true } });
  if (current) {
    const waited = (Date.now() - current.createdAt.getTime()) / 1000;
    if (waited < RESEND_COOLDOWN_SECONDS) throw new CooldownError(Math.ceil(RESEND_COOLDOWN_SECONDS - waited));
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const data = {
    codeHash: hashCode(userId, purpose, code, bound),
    attempts: 0,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + CODE_LIFETIME_MINUTES * 60_000),
  };
  await prisma.emailCode.upsert({
    where: { userId_purpose: { userId, purpose } },
    create: { userId, purpose, ...data },
    update: data,
  });
  return code;
}

export type CheckResult = "ok" | "invalid" | "expired" | "locked";

// Checks a code typed by the user. A correct code is used up; wrong guesses are counted.
export async function checkCode(userId: string, purpose: EmailCodePurpose, code: string, bound = ""): Promise<CheckResult> {
  const row = await prisma.emailCode.findUnique({ where: { userId_purpose: { userId, purpose } } });
  if (!row) return "expired";
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.emailCode.delete({ where: { id: row.id } });
    return "expired";
  }

  const expected = Buffer.from(row.codeHash, "hex");
  const given = Buffer.from(hashCode(userId, purpose, code, bound), "hex");
  if (expected.length === given.length && timingSafeEqual(expected, given)) {
    await prisma.emailCode.delete({ where: { id: row.id } });
    return "ok";
  }

  if (row.attempts + 1 >= MAX_ATTEMPTS) {
    await prisma.emailCode.delete({ where: { id: row.id } });
    return "locked";
  }
  await prisma.emailCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
  return "invalid";
}

export function codeProblem(result: Exclude<CheckResult, "ok">): string {
  if (result === "locked") return "Too many wrong codes. Request a new code.";
  if (result === "expired") return "This code has expired. Request a new one.";
  return "That code isn't right. Check it and try again.";
}