import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";

// Use after requireAuth. Lets the request through only if the account still exists, the token is newer than the
// last password change, and the email address is verified.
export async function requireVerified(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { emailVerifiedAt: true, passwordChangedAt: true },
    });

    if (!user || (user.passwordChangedAt && (req.tokenIssuedAt ?? 0) < Math.floor(user.passwordChangedAt.getTime() / 1000))) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }
    if (!user.emailVerifiedAt) {
      res.status(403).json({ error: "Verify your email address first", code: "EMAIL_NOT_VERIFIED" });
      return;
    }
    next();
  } catch (error) {
    console.error("requireVerified failed:", error);
    res.status(500).json({ error: "Something went wrong" });
  }
}