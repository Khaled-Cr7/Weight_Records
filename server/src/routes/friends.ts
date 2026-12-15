import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { blockedIdsFor, isBlockedEitherWay, publicUserSelect, relationBetween, sortedPair, UUID_RE } from "../lib/social.js";

const router = Router();

const MAX_PENDING_SENT = 50;

const requestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many friend requests. Please try again later." },
});

const NOT_FOUND = "User not found";

// GET /api/friends  -> { friends, incoming, outgoing }
// requestedByMe on a friend lets the app tell the user that a request they sent was accepted
router.get("/", async (req, res) => {
  try {
    const me = req.userId as string;
    const blocked = new Set(await blockedIdsFor(me));

    const rows = await prisma.friendship.findMany({
      where: { OR: [{ userAId: me }, { userBId: me }] },
      orderBy: { createdAt: "desc" },
      select: {
        status: true,
        requestedById: true,
        createdAt: true,
        respondedAt: true,
        userA: { select: publicUserSelect },
        userB: { select: publicUserSelect },
      },
    });

    const friends: unknown[] = [];
    const incoming: unknown[] = [];
    const outgoing: unknown[] = [];

    for (const row of rows) {
      const other = row.userA.id === me ? row.userB : row.userA;
      if (blocked.has(other.id)) continue;
      if (row.status === "ACCEPTED") friends.push({ user: other, since: row.respondedAt ?? row.createdAt, requestedByMe: row.requestedById === me });
      else if (row.requestedById === me) outgoing.push({ user: other, requestedAt: row.createdAt });
      else incoming.push({ user: other, requestedAt: row.createdAt });
    }

    friends.sort((a, b) => ((a as any).user.username as string).localeCompare((b as any).user.username));
    res.json({ friends, incoming, outgoing });
  } catch (error) {
    console.error("GET /api/friends failed:", error);
    res.status(500).json({ error: "Could not load your friends" });
  }
});

// POST /api/friends/requests  { userId } or { username }
router.post("/requests", requestLimiter, async (req, res) => {
  const parsed = z
    .object({ userId: z.string().regex(UUID_RE).optional(), username: z.string().trim().min(1).max(30).optional() })
    .refine((value) => !!value.userId !== !!value.username, "Send a userId or a username")
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Send a userId or a username" });
    return;
  }

  try {
    const me = req.userId as string;
    const target = await prisma.user.findFirst({
      where: {
        emailVerifiedAt: { not: null },
        ...(parsed.data.userId ? { id: parsed.data.userId } : { username: { equals: parsed.data.username, mode: "insensitive" } }),
      },
      select: publicUserSelect,
    });

    if (!target || (await isBlockedEitherWay(me, target.id))) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }
    if (target.id === me) {
      res.status(400).json({ error: "You can't add yourself" });
      return;
    }

    const relation = await relationBetween(me, target.id);
    if (relation === "friend") {
      res.status(409).json({ error: `You are already friends with ${target.username}` });
      return;
    }
    if (relation === "outgoing") {
      res.status(409).json({ error: "You already sent a request to this user" });
      return;
    }

    // They already asked us: sending a request back means yes
    if (relation === "incoming") {
      await prisma.friendship.update({
        where: { userAId_userBId: sortedPair(me, target.id) },
        data: { status: "ACCEPTED", respondedAt: new Date() },
      });
      res.json({ relation: "friend", user: target });
      return;
    }

    const pending = await prisma.friendship.count({ where: { requestedById: me, status: "PENDING" } });
    if (pending >= MAX_PENDING_SENT) {
      res.status(429).json({ error: "You have too many pending requests. Wait for some to be answered." });
      return;
    }

    await prisma.friendship.create({ data: { ...sortedPair(me, target.id), requestedById: me } });
    res.status(201).json({ relation: "outgoing", user: target });
  } catch (error) {
    console.error("POST /api/friends/requests failed:", error);
    res.status(500).json({ error: "Could not send the request" });
  }
});

// POST /api/friends/requests/:userId/accept
router.post("/requests/:userId/accept", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = req.params.userId;
    if (!UUID_RE.test(other) || (await isBlockedEitherWay(me, other))) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }

    const result = await prisma.friendship.updateMany({
      where: { ...sortedPair(me, other), status: "PENDING", requestedById: other },
      data: { status: "ACCEPTED", respondedAt: new Date() },
    });
    if (result.count === 0) {
      res.status(404).json({ error: "No request from this user" });
      return;
    }
    res.json({ relation: "friend" });
  } catch (error) {
    console.error("accept friend request failed:", error);
    res.status(500).json({ error: "Could not accept the request" });
  }
});

// DELETE /api/friends/requests/:userId  -> decline their request, or cancel yours
router.delete("/requests/:userId", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = req.params.userId;
    if (!UUID_RE.test(other)) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }
    const result = await prisma.friendship.deleteMany({ where: { ...sortedPair(me, other), status: "PENDING" } });
    if (result.count === 0) {
      res.status(404).json({ error: "No pending request with this user" });
      return;
    }
    res.json({ relation: "none" });
  } catch (error) {
    console.error("delete friend request failed:", error);
    res.status(500).json({ error: "Could not remove the request" });
  }
});

// GET /api/friends/blocked  -> people you blocked
router.get("/blocked", async (req, res) => {
  try {
    const rows = await prisma.userBlock.findMany({
      where: { blockerId: req.userId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, blocked: { select: publicUserSelect } },
    });
    res.json({ blocked: rows.map((row) => ({ user: row.blocked, blockedAt: row.createdAt })) });
  } catch (error) {
    console.error("GET /api/friends/blocked failed:", error);
    res.status(500).json({ error: "Could not load blocked users" });
  }
});

// POST /api/friends/blocked/:userId  -> block (also ends any friendship or request)
router.post("/blocked/:userId", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = req.params.userId;
    if (!UUID_RE.test(other) || other === me || !(await prisma.user.findUnique({ where: { id: other }, select: { id: true } }))) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }

    await prisma.$transaction([
      prisma.userBlock.upsert({
        where: { blockerId_blockedId: { blockerId: me, blockedId: other } },
        create: { blockerId: me, blockedId: other },
        update: {},
      }),
      prisma.friendship.deleteMany({ where: sortedPair(me, other) }),
    ]);
    res.json({ blocked: true });
  } catch (error) {
    console.error("block user failed:", error);
    res.status(500).json({ error: "Could not block this user" });
  }
});

// DELETE /api/friends/blocked/:userId  -> unblock
router.delete("/blocked/:userId", async (req, res) => {
  try {
    const other = req.params.userId;
    if (!UUID_RE.test(other)) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }
    await prisma.userBlock.deleteMany({ where: { blockerId: req.userId, blockedId: other } });
    res.json({ blocked: false });
  } catch (error) {
    console.error("unblock user failed:", error);
    res.status(500).json({ error: "Could not unblock this user" });
  }
});

// DELETE /api/friends/:userId  -> unfriend
router.delete("/:userId", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = req.params.userId;
    if (!UUID_RE.test(other)) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }
    const result = await prisma.friendship.deleteMany({ where: { ...sortedPair(me, other), status: "ACCEPTED" } });
    if (result.count === 0) {
      res.status(404).json({ error: "You are not friends with this user" });
      return;
    }
    res.json({ relation: "none" });
  } catch (error) {
    console.error("unfriend failed:", error);
    res.status(500).json({ error: "Could not remove this friend" });
  }
});

export default router;