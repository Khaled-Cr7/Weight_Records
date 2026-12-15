import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AVATAR_KEYS, BANNER_KEYS, blockedIdsFor, isBlockedEitherWay, publicUserSelect, relationBetween, UUID_RE, weekStreak } from "../lib/social.js";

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
  bannerKey: z.enum(BANNER_KEYS as [string, ...string[]]).nullable().optional(),
});

// PATCH /api/users/me  { displayName?, bio?, avatarKey?, bannerKey? }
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
        ...(data.bannerKey !== undefined ? { bannerKey: data.bannerKey } : {}),
      },
      select: { id: true, username: true, displayName: true, avatarKey: true, bannerKey: true, bio: true },
    });
    // Choosing another avatar removes the uploaded photo from the server
    if (data.avatarKey !== undefined) await prisma.avatarPhoto.deleteMany({ where: { userId: req.userId } });
    res.json({ user });
  } catch (error) {
    console.error("PATCH /api/users/me failed:", error);
    res.status(500).json({ error: "Could not save your profile" });
  }
});

const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const photoSchema = z.object({ image: z.string().min(100), mime: z.enum(["image/jpeg", "image/png"]) });

// Checks the first bytes, so only real JPEG or PNG pictures are stored
function looksLike(mime: string, data: Buffer): boolean {
  if (mime === "image/jpeg") return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
}

// POST /api/users/me/avatar  { image: base64, mime }  -> sets an uploaded photo as the avatar
router.post("/me/avatar", async (req, res) => {
  const parsed = photoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a JPEG or PNG picture" });
    return;
  }
  const data = Buffer.from(parsed.data.image, "base64");
  if (data.length > MAX_PHOTO_BYTES) {
    res.status(413).json({ error: "That picture is too large. Choose one under 3 MB." });
    return;
  }
  if (!looksLike(parsed.data.mime, data)) {
    res.status(400).json({ error: "That file is not a picture" });
    return;
  }
  try {
    const me = req.userId as string;
    await prisma.avatarPhoto.upsert({
      where: { userId: me },
      create: { userId: me, mime: parsed.data.mime, data },
      update: { mime: parsed.data.mime, data },
    });
    // The version in the key makes the app load the new picture instead of a cached one
    const user = await prisma.user.update({
      where: { id: me },
      data: { avatarKey: `photo:${Date.now().toString(36)}` },
      select: { id: true, username: true, displayName: true, avatarKey: true, bannerKey: true, bio: true },
    });
    res.json({ user });
  } catch (error) {
    console.error("POST /api/users/me/avatar failed:", error);
    res.status(500).json({ error: "Could not save the picture" });
  }
});

// GET /api/users/:id/avatar  -> the user's uploaded photo (not shown to people who blocked each other)
router.get("/:id/avatar", async (req, res) => {
  try {
    const me = req.userId as string;
    const id = req.params.id;
    if (!UUID_RE.test(id) || (id !== me && (await isBlockedEitherWay(me, id)))) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const photo = await prisma.avatarPhoto.findUnique({ where: { userId: id }, select: { mime: true, data: true } });
    if (!photo) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.setHeader("Content-Type", photo.mime);
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.send(Buffer.from(photo.data));
  } catch (error) {
    console.error("GET /api/users/:id/avatar failed:", error);
    res.status(500).json({ error: "Could not load the picture" });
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
      select: { ...publicUserSelect, bannerKey: true, bio: true, createdAt: true },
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

    // Challenges both users have joined, so a friend's profile shows what they do together
    let sharedChallenges: { id: string; name: string; kind: string; endAt: Date; ended: boolean }[] = [];
    if (relation === "friend") {
      const rows = await prisma.challenge.findMany({
        where: {
          AND: [
            { members: { some: { userId: me, status: "JOINED" } } },
            { members: { some: { userId: id, status: "JOINED" } } },
          ],
        },
        select: { id: true, name: true, kind: true, endAt: true, endedAt: true },
        orderBy: { endAt: "desc" },
        take: 20,
      });
      const now = Date.now();
      sharedChallenges = rows
        .map((c) => ({ id: c.id, name: c.name, kind: c.kind, endAt: c.endAt, ended: c.endedAt !== null || c.endAt.getTime() <= now }))
        .sort((a, b) => Number(a.ended) - Number(b.ended));
    }

    res.json({ user, relation, stats, sharedChallenges });
  } catch (error) {
    console.error("GET /api/users/:id failed:", error);
    res.status(500).json({ error: "Could not load this profile" });
  }
});

export default router;