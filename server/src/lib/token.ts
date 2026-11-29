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
    return { userId: payload.sub, issuedAt: typeof payload.iat === "number" ? payload.iat : 0 };
  } catch {
    return null;
  }
}