import { Router } from "express";
import { z } from "zod";
import { contributions, DAY_MS, fmtKg, fmtMetric, liftValue, type Metric, type Row } from "../lib/challengeEngine.js";
import { prisma } from "../lib/prisma.js";
import { blockedIdsFor, publicUserSelect, weekStreak } from "../lib/social.js";
import { MUSCLES } from "./challenges.js";

const router = Router();

const METRICS = ["VOLUME", "WORKOUTS", "SETS", "REPS", "DURATION", "DAYS", "WEEK_STREAK", "HEAVIEST", "ONE_RM", "MAX_REPS"] as const;
type LeaderboardMetric = (typeof METRICS)[number];

const querySchema = z.object({
  metric: z.enum(METRICS, { error: "Choose what to rank" }),
  period: z.enum(["WEEK", "MONTH", "D30", "ALL"]).default("MONTH"),
  exerciseId: z.string().min(1).max(100).optional(),
  muscle: z.enum(MUSCLES).optional(),
  tz: z.coerce.number().int().min(-840).max(840).default(0),
});

// The start of the period, in the user's own time zone (tz = minutes to add to UTC)
function periodStart(period: "WEEK" | "MONTH" | "D30" | "ALL", tz: number, now: Date): Date {
  const offset = tz * 60000;
  if (period === "ALL") return new Date(0);
  if (period === "D30") return new Date(now.getTime() - 30 * DAY_MS);
  const local = now.getTime() + offset;
  if (period === "MONTH") {
    const d = new Date(local);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - offset);
  }
  const dayIndex = Math.floor(local / DAY_MS);
  const sinceMonday = (dayIndex + 3) % 7; // 1 Jan 1970 was a Thursday
  return new Date((dayIndex - sinceMonday) * DAY_MS - offset);
}

type Person = { id: string; username: string; displayName: string | null; avatarKey: string | null };
type Score = { value: number; label: string; sub: string | null };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// GET /api/leaderboard?metric=&period=&exerciseId=&muscle=&tz=  -> you and your friends, ranked
router.get("/", async (req, res) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const { metric, period, exerciseId, muscle, tz } = parsed.data;
  const isLift = metric === "HEAVIEST" || metric === "ONE_RM" || metric === "MAX_REPS";
  const countsWithFocus = metric === "VOLUME" || metric === "WORKOUTS" || metric === "SETS" || metric === "REPS";

  if (isLift && !exerciseId) {
    res.status(400).json({ error: "Choose an exercise" });
    return;
  }
  if (exerciseId && muscle) {
    res.status(400).json({ error: "Pick an exercise or a muscle, not both" });
    return;
  }
  if ((muscle || (exerciseId && !isLift)) && !countsWithFocus) {
    res.status(400).json({ error: "This ranking can't be limited to one exercise or muscle" });
    return;
  }

  try {
    const me = req.userId as string;
    const now = new Date();
    const start = periodStart(period, tz, now);
    const end = new Date(now.getTime() + DAY_MS);

    let exercise: { id: string; name: string } | null = null;
    if (exerciseId) {
      exercise = await prisma.exercise.findUnique({ where: { id: exerciseId }, select: { id: true, name: true } });
      if (!exercise) {
        res.status(400).json({ error: "Exercise not found" });
        return;
      }
    }

    // You, plus your friends who have not hidden themselves (and nobody you blocked or who blocked you)
    const friendRows = await prisma.friendship.findMany({
      where: { status: "ACCEPTED", OR: [{ userAId: me }, { userBId: me }] },
      select: { userAId: true, userBId: true },
    });
    const blocked = new Set(await blockedIdsFor(me));
    const friendIds = friendRows.map((row) => (row.userAId === me ? row.userBId : row.userAId)).filter((id) => !blocked.has(id));
    const people: Person[] = await prisma.user.findMany({
      where: { OR: [{ id: me }, { id: { in: friendIds }, leaderboardVisible: true, emailVerifiedAt: { not: null } }] },
      select: publicUserSelect,
    });
    const ids = people.map((p) => p.id);

    const scores = new Map<string, Score>();
    const counting = { metric: metric as Metric, exerciseId: isLift ? null : exerciseId ?? null, muscle: muscle ?? null, startAt: start, endAt: end };

    if (countsWithFocus || metric === "DURATION") {
      const totals = new Map<string, number>(ids.map((id) => [id, 0]));
      for (const c of await contributions(counting, ids)) totals.set(c.userId, (totals.get(c.userId) ?? 0) + c.amount);
      for (const [id, total] of totals) {
        const value = Math.round(total * 100) / 100;
        scores.set(id, { value, label: fmtMetric(metric as Metric, value), sub: null });
      }
    } else if (metric === "DAYS" || metric === "WEEK_STREAK") {
      const sessions = await prisma.workoutSession.findMany({
        where: { userId: { in: ids }, status: "COMPLETED", ...(metric === "DAYS" ? { finishedAt: { gte: start, lt: end } } : { finishedAt: { not: null } }) },
        select: { userId: true, finishedAt: true },
      });
      const offset = tz * 60000;
      const dates = new Map<string, Date[]>(ids.map((id) => [id, []]));
      for (const s of sessions) dates.get(s.userId)?.push(new Date((s.finishedAt as Date).getTime() + offset));
      for (const [id, list] of dates) {
        const value = metric === "DAYS" ? new Set(list.map((d) => Math.floor(d.getTime() / DAY_MS))).size : weekStreak(list, new Date(now.getTime() + offset));
        scores.set(id, { value, label: metric === "DAYS" ? plural(value, "day", "days") : plural(value, "week", "weeks"), sub: null });
      }
    } else {
      // Best set of the exercise in the period
      const sets = await prisma.sessionSet.findMany({
        where: {
          isCompleted: true,
          setType: { not: "WARMUP" },
          reps: { gte: 1 },
          sessionExercise: {
            exerciseId: exerciseId as string,
            session: { userId: { in: ids }, status: "COMPLETED", finishedAt: { gte: start, lt: end } },
          },
        },
        select: { weightKg: true, reps: true, sessionExercise: { select: { session: { select: { userId: true } } } } },
      });
      const best = new Map<string, { value: number; weight: number; reps: number }>();
      for (const set of sets) {
        const weight = set.weightKg === null ? 0 : Number(set.weightKg);
        const reps = set.reps ?? 0;
        if (metric !== "MAX_REPS" && weight <= 0) continue;
        const value = liftValue(metric === "HEAVIEST" ? "HEAVIEST" : metric === "ONE_RM" ? "ONE_RM" : "MOST_REPS", weight, reps);
        const userId = set.sessionExercise.session.userId;
        const current = best.get(userId);
        if (!current || value > current.value || (value === current.value && reps > current.reps)) best.set(userId, { value, weight, reps });
      }
      for (const id of ids) {
        const b = best.get(id);
        if (!b) {
          scores.set(id, { value: 0, label: "No lift yet", sub: null });
        } else if (metric === "HEAVIEST") {
          scores.set(id, { value: b.value, label: fmtKg(b.value), sub: `x ${b.reps}` });
        } else if (metric === "ONE_RM") {
          scores.set(id, { value: b.value, label: `~${fmtKg(b.value)}`, sub: `${fmtKg(b.weight)} x ${b.reps}` });
        } else {
          scores.set(id, { value: b.value, label: `${b.reps} reps`, sub: b.weight > 0 ? `at ${fmtKg(b.weight)}` : "bodyweight" });
        }
      }
    }

    const sorted = people
      .map((user) => ({ user, ...(scores.get(user.id) ?? { value: 0, label: "-", sub: null }) }))
      .sort((a, b) => b.value - a.value || a.user.username.localeCompare(b.user.username));
    const max = sorted[0]?.value ?? 0;

    const rows: Row[] = [];
    sorted.forEach((item, i) => {
      rows.push({
        user: item.user,
        value: item.value,
        rank: i > 0 && sorted[i - 1].value === item.value ? rows[i - 1].rank : i + 1,
        label: item.label,
        sub: item.sub,
        at: null,
        badge: null,
        progress: max > 0 ? item.value / max : 0,
      });
    });

    res.json({
      metric,
      period,
      start,
      exercise,
      muscle: muscle ?? null,
      rows,
      me: rows.find((row) => row.user.id === me) ?? null,
      total: rows.length,
    });
  } catch (error) {
    console.error("GET /api/leaderboard failed:", error);
    res.status(500).json({ error: "Could not load the leaderboard" });
  }
});

// Popular lifts for quick choosing (only the ones that exist in the library)
const FEATURED: { id: string; label: string }[] = [
  { id: "Barbell_Bench_Press_-_Medium_Grip", label: "Bench press" },
  { id: "Barbell_Squat", label: "Squat" },
  { id: "Barbell_Deadlift", label: "Deadlift" },
  { id: "Standing_Military_Press", label: "Overhead press" },
  { id: "Pullups", label: "Pull-ups" },
  { id: "Pushups", label: "Push-ups" },
  { id: "Barbell_Curl", label: "Barbell curl" },
  { id: "Dips_-_Triceps_Version", label: "Dips" },
];

router.get("/featured", async (_req, res) => {
  try {
    const found = await prisma.exercise.findMany({ where: { id: { in: FEATURED.map((f) => f.id) } }, select: { id: true } });
    const ok = new Set(found.map((e) => e.id));
    res.json({ items: FEATURED.filter((f) => ok.has(f.id)) });
  } catch (error) {
    console.error("GET /api/leaderboard/featured failed:", error);
    res.status(500).json({ error: "Could not load exercises" });
  }
});

// Show or hide yourself on your friends' leaderboards
router.get("/privacy", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId as string }, select: { leaderboardVisible: true } });
  res.json({ visible: user?.leaderboardVisible ?? true });
});

router.put("/privacy", async (req, res) => {
  const parsed = z.object({ visible: z.boolean({ error: "visible must be true or false" }) }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  await prisma.user.update({ where: { id: req.userId as string }, data: { leaderboardVisible: parsed.data.visible } });
  res.json({ visible: parsed.data.visible });
});

export default router;