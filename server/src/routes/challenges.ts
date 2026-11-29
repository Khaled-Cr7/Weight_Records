import type { Request, Response } from "express";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { candidateFor, computeBoard, coreSelect, DAY_MS, ruleOf, type Core, type Row } from "../lib/challengeEngine.js";
import { prisma } from "../lib/prisma.js";
import { blockedIdsFor, isBlockedEitherWay, publicUserSelect, sortedPair, UUID_RE } from "../lib/social.js";

const router = Router();

const MAX_MEMBERS = 10; // including the creator
const MAX_ACTIVE_PER_USER = 10;

const createLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 1000 : 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You are creating too many challenges. Please try again later." },
});

export const MUSCLES = [
  "abdominals", "abductors", "adductors", "biceps", "calves", "chest", "forearms", "glutes", "hamstrings",
  "lats", "lower back", "middle back", "neck", "quadriceps", "shoulders", "traps", "triceps",
] as const;

// ---------- creating ----------

const metricSchema = z.enum(["WORKOUTS", "VOLUME", "SETS", "DURATION", "REPS"], { error: "Choose what to count" });
const exerciseIdSchema = z.string({ error: "Choose an exercise" }).min(1, "Choose an exercise").max(100);
const filterFields = {
  exerciseId: exerciseIdSchema.optional(),
  muscle: z.enum(MUSCLES).optional(),
};
const days = (max: number) => z.number({ error: "Choose how long it lasts" }).int().min(1, "At least 1 day").max(max, `At most ${max} days`);

const common = {
  name: z.string({ error: "Name is required" }).trim().min(1, "Name is required").max(60, "Name must be at most 60 characters"),
  friendIds: z.array(z.string().regex(UUID_RE, "Invalid id")).max(MAX_MEMBERS - 1, `At most ${MAX_MEMBERS - 1} friends`).default([]),
  tzOffsetMinutes: z.number().int().min(-840).max(840).default(0),
};

const createSchema = z.discriminatedUnion(
  "kind",
  [
    z.object({ ...common, kind: z.literal("RACE"), metric: metricSchema, days: days(90), ...filterFields }),
    z.object({
      ...common,
      kind: z.literal("STREAK"),
      perWeek: z.number({ error: "Choose the days per week" }).int().min(1, "At least 1 day a week").max(7, "At most 7 days a week"),
      weeks: z.number({ error: "Choose how many weeks" }).int().min(1, "At least 1 week").max(12, "At most 12 weeks"),
      lives: z.number().int().min(0).max(2).default(0),
    }),
    z.object({
      ...common,
      kind: z.literal("FIRST_TO_LIFT"),
      exerciseId: exerciseIdSchema,
      targetValue: z.number({ error: "Enter the weight" }).min(0, "Enter the weight").max(1000, "That weight is too high"), // 0 = bodyweight only
      targetReps: z.number({ error: "Enter the reps" }).int().min(1, "At least 1 rep").max(100),
      days: days(180),
    }),
    z.object({
      ...common,
      kind: z.literal("BEST_LIFT"),
      exerciseId: exerciseIdSchema,
      liftMeasure: z.enum(["HEAVIEST", "ONE_RM", "MOST_REPS"], { error: "Choose what counts" }),
      days: days(180),
    }),
    z.object({
      ...common,
      kind: z.literal("TARGET_RACE"),
      metric: metricSchema,
      targetValue: z.number({ error: "Enter the target" }).positive("Enter the target").max(10_000_000),
      days: days(180),
      ...filterFields,
    }),
    z.object({
      ...common,
      kind: z.literal("TEAM_GOAL"),
      metric: metricSchema,
      targetValue: z.number({ error: "Enter the goal" }).positive("Enter the goal").max(10_000_000),
      days: days(180),
      ...filterFields,
    }),
  ],
  { error: "Choose a challenge type" }
);

// POST /api/challenges  -> { id }
router.post("/", createLimiter, async (req, res) => {
  const parsed = createSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const input = parsed.data;

  try {
    const me = req.userId as string;
    const friendIds = [...new Set(input.friendIds)];
    if (friendIds.length === 0) {
      res.status(400).json({ error: "Invite at least one friend" });
      return;
    }

    // A filter is either one exercise or one muscle, and time cannot be split by exercise
    if ("exerciseId" in input || "muscle" in input) {
      const exerciseId = "exerciseId" in input ? input.exerciseId : undefined;
      const muscle = "muscle" in input ? input.muscle : undefined;
      if (exerciseId && muscle) {
        res.status(400).json({ error: "Pick an exercise or a muscle, not both" });
        return;
      }
      if (input.kind !== "FIRST_TO_LIFT" && input.kind !== "BEST_LIFT" && "metric" in input && input.metric === "DURATION" && (exerciseId || muscle)) {
        res.status(400).json({ error: "Training time can't be limited to one exercise or muscle" });
        return;
      }
      if (exerciseId) {
        const found = await prisma.exercise.findUnique({ where: { id: exerciseId }, select: { id: true, equipment: true } });
        if (!found) {
          res.status(400).json({ error: "Exercise not found" });
          return;
        }
        // A target of 0 kg means bodyweight, which only makes sense for bodyweight exercises
        if (input.kind === "FIRST_TO_LIFT" && input.targetValue === 0 && found.equipment !== "body only") {
          res.status(400).json({ error: "Enter the weight" });
          return;
        }
      }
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
      where: { userId: me, status: "JOINED", challenge: { endAt: { gt: now }, endedAt: null } },
    });
    if (active >= MAX_ACTIVE_PER_USER) {
      res.status(400).json({ error: `You can be in at most ${MAX_ACTIVE_PER_USER} active challenges` });
      return;
    }

    // Streaks are counted in whole days of the creator's own time zone
    const offset = input.tzOffsetMinutes * 60000;
    let startAt = now;
    let endAt: Date;
    if (input.kind === "STREAK") {
      startAt = new Date(Math.floor((now.getTime() + offset) / DAY_MS) * DAY_MS - offset);
      endAt = new Date(startAt.getTime() + input.weeks * 7 * DAY_MS);
    } else {
      endAt = new Date(now.getTime() + input.days * DAY_MS);
    }

    const challenge = await prisma.challenge.create({
      data: {
        creatorId: me,
        name: input.name,
        kind: input.kind,
        metric: "metric" in input ? input.metric : null,
        exerciseId: "exerciseId" in input ? input.exerciseId ?? null : null,
        muscle: "muscle" in input ? input.muscle ?? null : null,
        targetValue: "targetValue" in input ? input.targetValue : null,
        targetReps: "targetReps" in input ? input.targetReps : null,
        liftMeasure: "liftMeasure" in input ? input.liftMeasure : null,
        perWeek: "perWeek" in input ? input.perWeek : null,
        weeks: "weeks" in input ? input.weeks : null,
        lives: "lives" in input ? input.lives : null,
        tzOffsetMinutes: input.tzOffsetMinutes,
        startAt,
        endAt,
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

// ---------- listing ----------

const exerciseOf = (ch: Core) => (ch.exercise ? { id: ch.exercise.id, name: ch.exercise.name } : null);

const listSelect = {
  ...coreSelect,
  creator: { select: publicUserSelect },
  _count: { select: { members: { where: { status: "JOINED" as const } } } },
};

function toRowJson(row: Row) {
  return { user: row.user, value: row.value, rank: row.rank, label: row.label, sub: row.sub, at: row.at, badge: row.badge, progress: row.progress };
}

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
    const visible = memberships.filter((m) => m.challenge.creator.id === me || !hidden.has(m.challenge.creator.id));

    const shape = async (m: (typeof memberships)[number], withBoard: boolean) => {
      const { creator, _count, ...core } = m.challenge;
      let ended = core.endedAt !== null || core.endAt <= now;
      let endedAt: Date | null = core.endedAt;
      let mine: Row | undefined;
      if (withBoard) {
        const board = await computeBoard(core, me);
        ended = board.ended;
        endedAt = board.endedAt;
        mine = board.rows.find((row) => row.user.id === me);
      }
      return {
        id: core.id,
        name: core.name,
        kind: core.kind,
        metric: core.metric,
        rule: ruleOf(core),
        exercise: exerciseOf(core),
        startAt: core.startAt,
        endAt: ended && endedAt ? endedAt : core.endAt,
        ended,
        creator,
        memberCount: _count.members,
        myRank: mine?.rank ?? null,
        myLabel: mine?.label ?? null,
        myBadge: mine?.badge ?? null,
        myProgress: mine?.progress ?? null,
      };
    };

    const invites = await Promise.all(
      visible.filter((m) => m.status === "INVITED" && m.challenge.endedAt === null && m.challenge.endAt > now).map((m) => shape(m, false))
    );
    const joined = await Promise.all(visible.filter((m) => m.status === "JOINED").map((m) => shape(m, true)));

    res.json({
      invites,
      active: joined.filter((item) => !item.ended),
      past: joined
        .filter((item) => item.ended)
        .sort((a, b) => +new Date(b.endAt) - +new Date(a.endAt))
        .slice(0, 10),
    });
  } catch (error) {
    console.error("GET /api/challenges failed:", error);
    res.status(500).json({ error: "Could not load challenges" });
  }
});

// ---------- confirming lifts ----------

function candidateJson(candidate: NonNullable<Awaited<ReturnType<typeof candidateFor>>>) {
  return {
    setId: candidate.setId,
    weightKg: candidate.weightKg,
    reps: candidate.reps,
    value: candidate.value,
    performedAt: candidate.performedAt,
    workoutId: candidate.workoutId,
    workoutName: candidate.workoutName,
  };
}

// GET /api/challenges/claims/pending  -> lifts the user should confirm (shown after a workout)
router.get("/claims/pending", async (req, res) => {
  try {
    const me = req.userId as string;
    const now = new Date();
    const memberships = await prisma.challengeMember.findMany({
      where: {
        userId: me,
        status: "JOINED",
        challenge: { kind: { in: ["FIRST_TO_LIFT", "BEST_LIFT"] }, endedAt: null, endAt: { gt: now } },
      },
      select: { challenge: { select: coreSelect } },
    });

    const items = [];
    for (const { challenge } of memberships) {
      const candidate = await candidateFor(challenge, me);
      if (!candidate) continue;
      items.push({
        challengeId: challenge.id,
        challengeName: challenge.name,
        kind: challenge.kind,
        rule: ruleOf(challenge),
        exercise: exerciseOf(challenge),
        liftMeasure: challenge.liftMeasure,
        set: candidateJson(candidate),
      });
    }
    res.json({ items });
  } catch (error) {
    console.error("GET /api/challenges/claims/pending failed:", error);
    res.status(500).json({ error: "Could not check your lifts" });
  }
});

// ---------- one challenge ----------

// The user's membership row, or null (also null when the creator and the user blocked each other)
async function findMembership(challengeId: string, me: string) {
  if (!UUID_RE.test(challengeId)) return null;
  const member = await prisma.challengeMember.findUnique({
    where: { challengeId_userId: { challengeId, userId: me } },
    select: { id: true, status: true, joinedAt: true, challenge: { select: coreSelect } },
  });
  if (!member) return null;
  if (member.challenge.creatorId !== me && (await isBlockedEitherWay(me, member.challenge.creatorId))) return null;
  return member;
}

// GET /api/challenges/:id  -> the challenge with its board (members only)
router.get("/:id", async (req, res) => {
  try {
    const me = req.userId as string;
    const member = await findMembership(req.params.id, me);
    if (!member) {
      res.status(404).json({ error: "Challenge not found" });
      return;
    }

    const ch = member.challenge;
    const isCreator = ch.creatorId === me;
    const [board, creator, invitedRows, candidate] = await Promise.all([
      computeBoard(ch, me),
      prisma.user.findUnique({ where: { id: ch.creatorId }, select: publicUserSelect }),
      prisma.challengeMember.findMany({ where: { challengeId: ch.id, status: "INVITED" }, select: { user: { select: publicUserSelect } } }),
      member.status === "JOINED" ? candidateFor(ch, me) : Promise.resolve(null),
    ]);

    res.json({
      id: ch.id,
      name: ch.name,
      kind: ch.kind,
      metric: ch.metric,
      rule: ruleOf(ch),
      exercise: exerciseOf(ch),
      config: {
        muscle: ch.muscle,
        targetValue: ch.targetValue === null ? null : Number(ch.targetValue),
        targetReps: ch.targetReps,
        liftMeasure: ch.liftMeasure,
        perWeek: ch.perWeek,
        weeks: ch.weeks,
        lives: ch.lives,
      },
      startAt: ch.startAt,
      endAt: board.ended && board.endedAt ? board.endedAt : ch.endAt,
      ended: board.ended,
      creator,
      isCreator,
      myStatus: member.status,
      leaderboard: board.rows.map(toRowJson),
      team: board.team,
      streak: board.streak,
      pendingClaim: candidate ? candidateJson(candidate) : null,
      waiting: isCreator ? invitedRows.map((row) => row.user) : [],
      waitingCount: invitedRows.length,
    });
  } catch (error) {
    console.error("GET /api/challenges/:id failed:", error);
    res.status(500).json({ error: "Could not load the challenge" });
  }
});

const claimSchema = z.object({ sessionSetId: z.string().regex(UUID_RE, "Invalid set") });

// POST /api/challenges/:id/claims  { sessionSetId }  -> the member confirms the lift
router.post("/:id/claims", async (req, res) => {
  const parsed = claimSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid set" });
    return;
  }
  try {
    const me = req.userId as string;
    const member = await findMembership(req.params.id, me);
    if (!member || member.status !== "JOINED") {
      res.status(404).json({ error: "Challenge not found" });
      return;
    }
    const ch = member.challenge;
    if (ch.kind !== "FIRST_TO_LIFT" && ch.kind !== "BEST_LIFT") {
      res.status(400).json({ error: "This challenge has no lifts to confirm" });
      return;
    }
    if (ch.endedAt !== null || ch.endAt <= new Date()) {
      res.status(409).json({ error: "This challenge has ended" });
      return;
    }

    // Only the lift the app asked about counts (its values come from the workout, not from the request)
    const candidate = await candidateFor(ch, me);
    if (!candidate || candidate.setId !== parsed.data.sessionSetId) {
      res.status(409).json({ error: "That lift can't be confirmed (it changed or was already handled)" });
      return;
    }

    await prisma.challengeClaim.create({
      data: {
        challengeId: ch.id,
        userId: me,
        sessionSetId: candidate.setId,
        status: "CONFIRMED",
        weightKg: candidate.weightKg,
        reps: candidate.reps,
        value: candidate.value,
        performedAt: candidate.performedAt,
      },
    });

    // First to lift: the first confirmation ends the challenge
    let won = false;
    if (ch.kind === "FIRST_TO_LIFT") {
      const result = await prisma.challenge.updateMany({ where: { id: ch.id, endedAt: null }, data: { endedAt: new Date() } });
      won = result.count === 1;
    }

    res.status(201).json({ ok: true, won });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      res.status(409).json({ error: "That lift was already handled" });
      return;
    }
    console.error("POST /api/challenges/:id/claims failed:", error);
    res.status(500).json({ error: "Could not confirm the lift" });
  }
});

// POST /api/challenges/:id/claims/dismiss  { sessionSetId }  -> "that's not right / don't count it"
router.post("/:id/claims/dismiss", async (req, res) => {
  const parsed = claimSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid set" });
    return;
  }
  try {
    const me = req.userId as string;
    const member = await findMembership(req.params.id, me);
    if (!member || member.status !== "JOINED" || !member.challenge.exerciseId) {
      res.status(404).json({ error: "Challenge not found" });
      return;
    }
    const ch = member.challenge;
    const set = await prisma.sessionSet.findFirst({
      where: {
        id: parsed.data.sessionSetId,
        isCompleted: true,
        sessionExercise: { exerciseId: ch.exerciseId as string, session: { userId: me, status: "COMPLETED" } },
      },
      select: { weightKg: true, reps: true, sessionExercise: { select: { session: { select: { finishedAt: true } } } } },
    });
    if (!set) {
      res.status(404).json({ error: "Set not found" });
      return;
    }

    await prisma.challengeClaim.upsert({
      where: { challengeId_userId_sessionSetId: { challengeId: ch.id, userId: me, sessionSetId: parsed.data.sessionSetId } },
      create: {
        challengeId: ch.id,
        userId: me,
        sessionSetId: parsed.data.sessionSetId,
        status: "DISMISSED",
        weightKg: set.weightKg ?? 0,
        reps: set.reps ?? 0,
        value: 0,
        performedAt: set.sessionExercise.session.finishedAt ?? new Date(),
      },
      update: {},
    });
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/challenges/:id/claims/dismiss failed:", error);
    res.status(500).json({ error: "Could not dismiss the lift" });
  }
});

// ---------- joining, leaving, deleting ----------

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
    if (member.challenge.endedAt !== null || member.challenge.endAt <= now) {
      res.status(409).json({ error: "This challenge has ended" });
      return;
    }
    const active = await prisma.challengeMember.count({
      where: { userId: me, status: "JOINED", challenge: { endAt: { gt: now }, endedAt: null } },
    });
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

// decline (an invite) and leave (a challenge you joined) both remove your place
async function removeSelf(req: Request, res: Response, wanted: "INVITED" | "JOINED") {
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