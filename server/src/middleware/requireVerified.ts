import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { runWithUnit } from "../lib/units.js";

// Use after requireAuth. Lets the request through only if the account still exists, the token is newer than the
// last password change, and the email address is verified. Also makes the user's weight unit available to
// text the server writes (see lib/units.ts).
export async function requireVerified(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { emailVerifiedAt: true, passwordChangedAt: true, settings: { select: { weightUnit: true } } },
    });

    if (!user || (user.passwordChangedAt && (req.tokenIssuedAt ?? 0) < Math.floor(user.passwordChangedAt.getTime() / 1000))) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }
    if (!user.emailVerifiedAt) {
      res.status(403).json({ error: "Verify your email address first", code: "EMAIL_NOT_VERIFIED" });
      return;
    }
    runWithUnit(user.settings?.weightUnit ?? "KG", () => next());
  } catch (error) {
    console.error("requireVerified failed:", error);
    res.status(500).json({ error: "Something went wrong" });
  }
}
