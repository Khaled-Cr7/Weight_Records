import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { blockedIdsFor, isBlockedEitherWay, publicUserSelect, sortedPair, UUID_RE } from "../lib/social.js";

const router = Router();

const MAX_MEMBERS = 10; // including the creator
const MAX_ACTIVE_PER_USER = 10;
const DAY_MS = 24 * 3600 * 1000;

const createLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You are creating too many challenges. Please try again later." },
});

type Metric = "WORKOUTS" | "VOLUME" | "SETS" | "DURATION";

// Score of each user: finished workouts (and their completed, non-warm-up sets) between start and end
async function scoresFor(metric: Metric, start: Date, end: Date, userIds: string[]): Promise<Map<string, number>> {
  const scores = new Map<string, number>(userIds.map((id) => [id, 0]));
  if (userIds.length === 0) return scores;

  const sessionWhere = { userId: { in: userIds }, status: "COMPLETED" as const, finishedAt: { gte: start, lt: end } };

  if (metric === "WORKOUTS" || metric === "DURATION") {
    const rows = await prisma.workoutSession.groupBy({
      by: ["userId"],
      where: sessionWhere,
      _count: { _all: true },
      _sum: { durationSeconds: true },
    });
    for (const row of rows) scores.set(row.userId, metric === "WORKOUTS" ? row._count._all : row._sum.durationSeconds ?? 0);
    return scores;
  }

  const sets = await prisma.sessionSet.findMany({
    where: { isCompleted: true, setType: { not: "WARMUP" }, sessionExercise: { session: sessionWhere } },
    select: { weightKg: true, reps: true, sessionExercise: { select: { session: { select: { userId: true } } } } },
  });
  for (const set of sets) {
    const userId = set.sessionExercise.session.userId;
    const add = metric === "SETS" ? 1 : Number(set.weightKg ?? 0) * (set.reps ?? 0);
    scores.set(userId, (scores.get(userId) ?? 0) + add);
  }
  for (const [id, value] of scores) scores.set(id, Math.round(value * 100) / 100);
  return scores;
}

type Row = { user: { id: string; username: string; displayName: string | null; avatarKey: string | null }; value: number; rank: number };

// Joined members ranked by score (equal scores share a rank); people the viewer blocked, or who blocked them, are left out
async function leaderboard(
  challenge: { id: string; metric: Metric; startAt: Date; endAt: Date },
  viewerId: string
): Promise<Row[]> {
  const hidden = new Set(await blockedIdsFor(viewerId));
  const members = await prisma.challengeMember.findMany({
    where: { challengeId: challenge.id, status: "JOINED" },
    select: { user: { select: publicUserSelect } },
  });
  const visible = members.map((m) => m.user).filter((user) => !hidden.has(user.id));
  const scores = await scoresFor(challenge.metric, challenge.startAt, challenge.endAt, visible.map((u) => u.id));

  const sorted = visible
    .map((user) => ({ user, value: scores.get(user.id) ?? 0 }))
    .sort((a, b) => b.value - a.value || a.user.username.localeCompare(b.user.username));

  return sorted.map((row, index) => ({
    ...row,
    rank: index > 0 && sorted[index - 1].value === row.value ? 0 : index + 1,
  })).reduce<Row[]>((acc, row) => {
    acc.push({ ...row, rank: row.rank === 0 ? acc[acc.length - 1].rank : row.rank });
    return acc;
  }, []);
}

const createSchema = z.object({
  name: z.string({ error: "Name is required" }).trim().min(1, "Name is required").max(60, "Name must be at most 60 characters"),
  metric: z.enum(["WORKOUTS", "VOLUME", "SETS", "DURATION"], { error: "Choose what to compete on" }),
  days: z.number({ error: "Choose how long it lasts" }).int().min(1, "At least 1 day").max(90, "At most 90 days"),
  friendIds: z.array(z.string().regex(UUID_RE, "Invalid id")).max(MAX_MEMBERS - 1, `At most ${MAX_MEMBERS - 1} friends`).default([]),
});

// POST /api/challenges  { name, metric, days, friendIds[] }  -> { id }
router.post("/", createLimiter, async (req, res) => {
  const parsed = createSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  try {
    const me = req.userId as string;
    const { name, metric, days } = parsed.data;
    const friendIds = [...new Set(parsed.data.friendIds)];

    if (friendIds.length === 0) {
      res.status(400).json({ error: "Invite at least one friend" });
      return;
    }

    const pairs = friendIds.filter((id) => id !== me).map((id) => sortedPair(me, id));
    const friendRows = pairs.length
      ? await prisma.friendship.findMany({ where: { status: "ACCEPTED", OR: pairs }, select: { userAId: true, userBId: true } })
      : [];
    const friends = new Set(friendRows.map((row) => (row.userAId === me ? row.userBId : row.userAId)));
    const blocked = new Set(await blockedIdsFor(me));
    if (friendIds.some((id) => !friends.has(id) || blocked.has(id))) {
      res.status(403).json({ error: "You can only invite your friends" });
      return;
    }

    const now = new Date();
    const active = await prisma.challengeMember.count({
      where: { userId: me, status: "JOINED", challenge: { endAt: { gt: now } } },
    });
    if (active >= MAX_ACTIVE_PER_USER) {
      res.status(400).json({ error: `You can be in at most ${MAX_ACTIVE_PER_USER} active challenges` });
      return;
    }

    const challenge = await prisma.challenge.create({
      data: {
        creatorId: me,
        name,
        metric,
        startAt: now,
        endAt: new Date(now.getTime() + days * DAY_MS),
        members: {
          create: [
            { userId: me, status: "JOINED", joinedAt: now },
            ...friendIds.map((userId) => ({ userId, status: "INVITED" as const })),
          ],
        },
      },
      select: { id: true },
    });

    res.status(201).json({ id: challenge.id });
  } catch (error) {
    console.error("POST /api/challenges failed:", error);
    res.status(500).json({ error: "Could not create the challenge" });
  }
});

const listSelect = {
  id: true,
  name: true,
  metric: true,
  startAt: true,
  endAt: true,
  creator: { select: publicUserSelect },
  _count: { select: { members: { where: { status: "JOINED" as const } } } },
} satisfies Prisma.ChallengeSelect;

// GET /api/challenges  -> { invites, active, past }
router.get("/", async (req, res) => {
  try {
    const me = req.userId as string;
    const now = new Date();
    const hidden = new Set(await blockedIdsFor(me));

    const memberships = await prisma.challengeMember.findMany({
      where: { userId: me },
      orderBy: { challenge: { endAt: "asc" } },
      select: { status: true, challenge: { select: listSelect } },
    });

    const shape = async (m: (typeof memberships)[number], withRank: boolean) => {
      const { _count, ...challenge } = m.challenge;
      let myRank: number | null = null;
      let myValue: number | null = null;
      if (withRank) {
        const board = await leaderboard(challenge, me);
        const mine = board.find((row) => row.user.id === me);
        myRank = mine?.rank ?? null;
        myValue = mine?.value ?? null;
      }
      return { ...challenge, memberCount: _count.members, myRank, myValue, ended: challenge.endAt <= now };
    };

    const visible = memberships.filter((m) => m.challenge.creator.id === me || !hidden.has(m.challenge.creator.id));

    const invites = await Promise.all(
      visible.filter((m) => m.status === "INVITED" && m.challenge.endAt > now).map((m) => shape(m, false))
    );
    const active = await Promise.all(visible.filter((m) => m.status === "JOINED" && m.challenge.endAt > now).map((m) => shape(m, true)));
    const past = await Promise.all(
      visible
        .filter((m) => m.status === "JOINED" && m.challenge.endAt <= now)
        .reverse()
        .slice(0, 10)
        .map((m) => shape(m, true))
    );

    res.json({ invites, active, past });
  } catch (error) {
    console.error("GET /api/challenges failed:", error);
    res.status(500).json({ error: "Could not load challenges" });
  }
});

// The user's membership row, or null (also null when the creator and the user blocked each other)
async function findMembership(challengeId: string, me: string) {
  if (!UUID_RE.test(challengeId)) return null;
  const member = await prisma.challengeMember.findUnique({
    where: { challengeId_userId: { challengeId, userId: me } },
    select: { id: true, status: true, challenge: { select: { id: true, name: true, metric: true, startAt: true, endAt: true, creatorId: true } } },
  });
  if (!member) return null;
  if (member.challenge.creatorId !== me && (await isBlockedEitherWay(me, member.challenge.creatorId))) return null;
  return member;
}

// GET /api/challenges/:id  -> the challenge with its leaderboard (members only)
router.get("/:id", async (req, res) => {
  try {
    const me = req.userId as string;
    const member = await findMembership(req.params.id, me);
    if (!member) {
      res.status(404).json({ error: "Challenge not found" });
      return;
    }

    const challenge = member.challenge;
    const isCreator = challenge.creatorId === me;
    const [board, creator, invitedRows] = await Promise.all([
      leaderboard(challenge, me),
      prisma.user.findUnique({ where: { id: challenge.creatorId }, select: publicUserSelect }),
      prisma.challengeMember.findMany({
        where: { challengeId: challenge.id, status: "INVITED" },
        select: { user: { select: publicUserSelect } },
      }),
    ]);

    const ended = challenge.endAt <= new Date();
    res.json({
      id: challenge.id,
      name: challenge.name,
      metric: challenge.metric,
      startAt: challenge.startAt,
      endAt: challenge.endAt,
      ended,
      creator,
      isCreator,
      myStatus: member.status,
      leaderboard: board,
      waiting: isCreator ? invitedRows.map((row) => row.user) : [],
      waitingCount: invitedRows.length,
    });
  } catch (error) {
    console.error("GET /api/challenges/:id failed:", error);
    res.status(500).json({ error: "Could not load the challenge" });
  }
});

// POST /api/challenges/:id/join
router.post("/:id/join", async (req, res) => {
  try {
    const me = req.userId as string;
    const member = await findMembership(req.params.id, me);
    if (!member) {
      res.status(404).json({ error: "Challenge not found" });
      return;
    }
    if (member.status === "JOINED") {
      res.status(409).json({ error: "You already joined this challenge" });
      return;
    }
    const now = new Date();
    if (member.challenge.endAt <= now) {
      res.status(409).json({ error: "This challenge has ended" });
      return;
    }
    const active = await prisma.challengeMember.count({ where: { userId: me, status: "JOINED", challenge: { endAt: { gt: now } } } });
    if (active >= MAX_ACTIVE_PER_USER) {
      res.status(400).json({ error: `You can be in at most ${MAX_ACTIVE_PER_USER} active challenges` });
      return;
    }
    await prisma.challengeMember.update({ where: { id: member.id }, data: { status: "JOINED", joinedAt: now } });
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/challenges/:id/join failed:", error);
    res.status(500).json({ error: "Could not join the challenge" });
  }
});

// POST /api/challenges/:id/decline  (an invite)  and  /leave (a challenge you joined) both remove your place
async function removeSelf(req: import("express").Request, res: import("express").Response, wanted: "INVITED" | "JOINED") {
  try {
    const me = req.userId as string;
    const member = await findMembership(String(req.params.id), me);
    if (!member) {
      res.status(404).json({ error: "Challenge not found" });
      return;
    }
    if (member.status !== wanted) {
      res.status(409).json({ error: wanted === "INVITED" ? "You already joined this challenge" : "You haven't joined this challenge" });
      return;
    }
    if (member.challenge.creatorId === me) {
      res.status(400).json({ error: "You started this challenge. Delete it instead." });
      return;
    }
    await prisma.challengeMember.delete({ where: { id: member.id } });
    res.json({ ok: true });
  } catch (error) {
    console.error("leave/decline challenge failed:", error);
    res.status(500).json({ error: "Could not update the challenge" });
  }
}
router.post("/:id/decline", (req, res) => removeSelf(req, res, "INVITED"));
router.post("/:id/leave", (req, res) => removeSelf(req, res, "JOINED"));

// DELETE /api/challenges/:id  (creator only, removes it for everyone)
router.delete("/:id", async (req, res) => {
  try {
    const me = req.userId as string;
    const id = req.params.id;
    const challenge = UUID_RE.test(id) ? await prisma.challenge.findUnique({ where: { id }, select: { creatorId: true } }) : null;
    if (!challenge || challenge.creatorId !== me) {
      res.status(404).json({ error: "Challenge not found" });
      return;
    }
    await prisma.challenge.delete({ where: { id } });
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/challenges/:id failed:", error);
    res.status(500).json({ error: "Could not delete the challenge" });
  }
});

export default router;