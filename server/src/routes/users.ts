import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AVATAR_KEYS, blockedIdsFor, isBlockedEitherWay, publicUserSelect, relationBetween, UUID_RE, weekStreak } from "../lib/social.js";

const router = Router();

// GET /api/users/search?q=  -> people whose username or display name contains q (at least 2 letters)
router.get("/search", async (req, res) => {
  try {
    const me = req.userId as string;
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 30) : "";
    if (q.length < 2) {
      res.json({ users: [] });
      return;
    }

    const hidden = await blockedIdsFor(me);
    const users = await prisma.user.findMany({
      where: {
        id: { notIn: [me, ...hidden] },
        emailVerifiedAt: { not: null },
        OR: [{ username: { contains: q, mode: "insensitive" } }, { displayName: { contains: q, mode: "insensitive" } }],
      },
      orderBy: { username: "asc" },
      take: 20,
      select: publicUserSelect,
    });

    const links = await prisma.friendship.findMany({
      where: { OR: [{ userAId: me, userBId: { in: users.map((u) => u.id) } }, { userBId: me, userAId: { in: users.map((u) => u.id) } }] },
      select: { userAId: true, userBId: true, status: true, requestedById: true },
    });

    res.json({
      users: users.map((user) => {
        const link = links.find((row) => row.userAId === user.id || row.userBId === user.id);
        const relation = !link ? "none" : link.status === "ACCEPTED" ? "friend" : link.requestedById === me ? "outgoing" : "incoming";
        return { ...user, relation };
      }),
    });
  } catch (error) {
    console.error("GET /api/users/search failed:", error);
    res.status(500).json({ error: "Could not search" });
  }
});

const profileSchema = z.object({
  displayName: z.string().trim().max(40, "Name can be at most 40 characters").nullable().optional(),
  bio: z.string().trim().max(160, "Bio can be at most 160 characters").nullable().optional(),
  avatarKey: z.enum(AVATAR_KEYS as [string, ...string[]]).nullable().optional(),
});

// PATCH /api/users/me  { displayName?, bio?, avatarKey? }
router.patch("/me", async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  try {
    const data = parsed.data;
    const user = await prisma.user.update({
      where: { id: req.userId },
      data: {
        ...(data.displayName !== undefined ? { displayName: data.displayName || null } : {}),
        ...(data.bio !== undefined ? { bio: data.bio || null } : {}),
        ...(data.avatarKey !== undefined ? { avatarKey: data.avatarKey } : {}),
      },
      select: { id: true, username: true, displayName: true, avatarKey: true, bio: true },
    });
    res.json({ user });
  } catch (error) {
    console.error("PATCH /api/users/me failed:", error);
    res.status(500).json({ error: "Could not save your profile" });
  }
});

// GET /api/users/:id  -> a profile. Stats are only shown to the user and their friends.
router.get("/:id", async (req, res) => {
  try {
    const me = req.userId as string;
    const id = req.params.id;
    if (!UUID_RE.test(id) || (id !== me && (await isBlockedEitherWay(me, id)))) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const user = await prisma.user.findFirst({
      where: { id, emailVerifiedAt: { not: null } },
      select: { ...publicUserSelect, bio: true, createdAt: true },
    });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const relation = await relationBetween(me, id);
    let stats: { workoutCount: number; last30Days: number; weekStreak: number; lastWorkoutAt: string | null } | null = null;

    if (relation === "self" || relation === "friend") {
      const finished = await prisma.workoutSession.findMany({
        where: { userId: id, status: "COMPLETED" },
        select: { startedAt: true },
        orderBy: { startedAt: "desc" },
      });
      const monthAgo = Date.now() - 30 * 86400000;
      stats = {
        workoutCount: finished.length,
        last30Days: finished.filter((item) => item.startedAt.getTime() >= monthAgo).length,
        weekStreak: weekStreak(finished.map((item) => item.startedAt)),
        lastWorkoutAt: finished[0]?.startedAt.toISOString() ?? null,
      };
    }

    res.json({ user, relation, stats });
  } catch (error) {
    console.error("GET /api/users/:id failed:", error);
    res.status(500).json({ error: "Could not load this profile" });
  }
});

export default router;