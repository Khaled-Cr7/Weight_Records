import { createHmac } from "node:crypto";
import jwt from "jsonwebtoken";

const TOKEN_LIFETIME = "30d";

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or shorter than 32 characters in server/.env");
  }
  return secret;
}

// Call once at startup so a missing secret stops the server immediately
export function checkAuthConfig(): void {
  getSecret();
}

export function signToken(userId: string): string {
  return jwt.sign({}, getSecret(), { subject: userId, expiresIn: TOKEN_LIFETIME });
}

// Returns the user id (and when the token was issued, in seconds) of a valid token, or null if it is invalid or expired
export function verifyToken(token: string): { userId: string; issuedAt: number } | null {
  try {
    const payload = jwt.verify(token, getSecret());
    if (typeof payload !== "object" || typeof payload.sub !== "string") return null;
    if (payload.aud) return null; // special-purpose tokens (like password reset) are not sign-in tokens
    return { userId: payload.sub, issuedAt: typeof payload.iat === "number" ? payload.iat : 0 };
  } catch {
    return null;
  }
}

const RESET_AUDIENCE = "password-reset";

// A fingerprint of the current password hash: a reset token stops working as soon as the password changes
export function passwordFingerprint(passwordHash: string): string {
  return createHmac("sha256", getSecret()).update(passwordHash).digest("hex").slice(0, 32);
}

// Given to the user after they enter the right emailed code; needed to choose the new password (valid 10 minutes)
export function signResetToken(userId: string, passwordHash: string): string {
  return jwt.sign({ fp: passwordFingerprint(passwordHash) }, getSecret(), {
    subject: userId,
    audience: RESET_AUDIENCE,
    expiresIn: "10m",
  });
}

export function verifyResetToken(token: string): { userId: string; fingerprint: string } | null {
  try {
    const payload = jwt.verify(token, getSecret(), { audience: RESET_AUDIENCE });
    if (typeof payload !== "object" || typeof payload.sub !== "string" || typeof payload.fp !== "string") return null;
    return { userId: payload.sub, fingerprint: payload.fp };
  } catch {
    return null;
  }
}