import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

// Numbers for the Home and Progress tabs. Everything is worked out from finished workouts, nothing is stored.
// Weeks start on Monday in the user's own time zone (tz = minutes to add to UTC, like the leaderboard).

const router = Router();

const DAY_MS = 24 * 3600 * 1000;
const tzSchema = z.coerce.number().int().min(-840).max(840).default(0);

// Days since 1970-01-01 in the user's time zone
const localDay = (date: Date, tz: number) => Math.floor((date.getTime() + tz * 60000) / DAY_MS);
// 1970-01-01 was a Thursday, so adding 3 lines weeks up on Monday
const weekOf = (day: number) => Math.floor((day + 3) / 7);
const mondayOf = (week: number) => week * 7 - 3;
const dayText = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
// The UTC moment the user's local day starts
const dayStart = (day: number, tz: number) => new Date(day * DAY_MS - tz * 60000);

const round2 = (n: number) => Math.round(n * 100) / 100;
const volumeOf = (sets: { weightKg: Prisma.Decimal | null; reps: number | null }[]) =>
  round2(sets.reduce((sum, set) => sum + Number(set.weightKg ?? 0) * (set.reps ?? 0), 0));

// Weeks in a row (ending this week, or last week if nothing yet this week) with at least one workout
function weekStreak(weeks: Set<number>, current: number): number {
  let week = weeks.has(current) ? current : current - 1;
  let streak = 0;
  while (weeks.has(week)) {
    streak++;
    week--;
  }
  return streak;
}

// The routine to suggest next:
// - after a routine of a program, the next routine of that program (wrapping around)
// - otherwise the routine the user has not done for the longest time (never done comes first)
async function nextRoutine(userId: string) {
  const routines = await prisma.routine.findMany({
    where: { ownerId: userId, deletedAt: null, OR: [{ programId: null }, { program: { deletedAt: null } }] },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, programId: true, program: { select: { name: true } } },
  });
  if (routines.length === 0) return null;

  const ids = routines.map((r) => r.id);
  const lastDone = await prisma.workoutSession.findFirst({
    where: { userId, status: "COMPLETED", sourceRoutineId: { in: ids } },
    orderBy: { finishedAt: "desc" },
    select: { sourceRoutineId: true },
  });

  let pick: { id: string; reason: string } | null = null;
  const last = lastDone ? routines.find((r) => r.id === lastDone.sourceRoutineId) : undefined;
  if (last?.programId) {
    const inProgram = routines.filter((r) => r.programId === last.programId);
    const index = inProgram.findIndex((r) => r.id === last.id);
    pick = { id: inProgram[(index + 1) % inProgram.length].id, reason: `Next in ${last.program?.name ?? "your program"}` };
  } else {
    const done = await prisma.workoutSession.groupBy({
      by: ["sourceRoutineId"],
      where: { userId, status: "COMPLETED", sourceRoutineId: { in: ids } },
      _max: { finishedAt: true },
    });
    const lastTime = new Map(done.map((row) => [row.sourceRoutineId, row._max.finishedAt?.getTime() ?? 0]));
    const oldest = [...routines].sort((a, b) => (lastTime.get(a.id) ?? -1) - (lastTime.get(b.id) ?? -1))[0];
    pick = { id: oldest.id, reason: lastTime.has(oldest.id) ? "Not trained for a while" : "Not done yet" };
  }

  const routine = await prisma.routine.findUniqueOrThrow({
    where: { id: pick.id },
    select: {
      id: true,
      name: true,
      imageKey: true,
      program: { select: { id: true, name: true } },
      exercises: {
        select: { restSeconds: true, exercise: { select: { primaryMuscles: true } }, _count: { select: { sets: true } } },
      },
    },
  });

  // Time: the average of the last few times it was done, otherwise about 45 s of work plus the rest per set
  const recent = await prisma.workoutSession.findMany({
    where: { userId, status: "COMPLETED", sourceRoutineId: routine.id, durationSeconds: { not: null } },
    orderBy: { finishedAt: "desc" },
    take: 3,
    select: { durationSeconds: true },
  });
  const setCount = routine.exercises.reduce((sum, item) => sum + item._count.sets, 0);
  const estimateSeconds = recent.length
    ? recent.reduce((sum, row) => sum + (row.durationSeconds ?? 0), 0) / recent.length
    : routine.exercises.reduce((sum, item) => sum + item._count.sets * (45 + item.restSeconds), 0);

  const muscleCount = new Map<string, number>();
  for (const item of routine.exercises) {
    const muscle = item.exercise.primaryMuscles[0];
    if (muscle) muscleCount.set(muscle, (muscleCount.get(muscle) ?? 0) + item._count.sets);
  }

  return {
    routineId: routine.id,
    name: routine.name,
    imageKey: routine.imageKey,
    program: routine.program,
    reason: pick.reason,
    exerciseCount: routine.exercises.length,
    setCount,
    minutes: setCount === 0 ? 0 : Math.max(5, Math.round(estimateSeconds / 60 / 5) * 5),
    muscles: [...muscleCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name),
  };
}

// GET /api/stats/home?tz=
router.get("/home", async (req, res) => {
  const tz = tzSchema.safeParse(req.query.tz);
  if (!tz.success) {
    res.status(400).json({ error: "Invalid time zone" });
    return;
  }
  try {
    const userId = req.userId as string;
    const offset = tz.data;
    const today = localDay(new Date(), offset);
    const thisWeek = weekOf(today);

    const [settings, finished, last, next] = await Promise.all([
      prisma.userSettings.findUnique({ where: { userId }, select: { weeklyWorkoutGoal: true } }),
      prisma.workoutSession.findMany({ where: { userId, status: "COMPLETED" }, select: { startedAt: true } }),
      prisma.workoutSession.findFirst({
        where: { userId, status: "COMPLETED" },
        orderBy: { finishedAt: "desc" },
        select: {
          id: true,
          name: true,
          finishedAt: true,
          startedAt: true,
          durationSeconds: true,
          exercises: { select: { sets: { where: { isCompleted: true }, select: { weightKg: true, reps: true } } } },
        },
      }),
      nextRoutine(userId),
    ]);

    const days = finished.map((row) => localDay(row.startedAt, offset));
    const monday = mondayOf(thisWeek);
    const weekDays = Array.from({ length: 7 }, (_, i) => days.includes(monday + i));
    const lastSets = last?.exercises.flatMap((item) => item.sets) ?? [];

    res.json({
      totalWorkouts: finished.length,
      week: {
        count: days.filter((day) => weekOf(day) === thisWeek).length,
        goal: settings?.weeklyWorkoutGoal ?? 3,
        days: weekDays,
        todayIndex: today - monday,
      },
      weekStreak: weekStreak(new Set(days.map(weekOf)), thisWeek),
      next,
      lastWorkout: last
        ? {
            id: last.id,
            name: last.name,
            date: (last.finishedAt ?? last.startedAt).toISOString(),
            durationSeconds: last.durationSeconds,
            setCount: lastSets.length,
            volumeKg: volumeOf(lastSets),
          }
        : null,
    });
  } catch (error) {
    console.error("GET /api/stats/home failed:", error);
    res.status(500).json({ error: "Could not load your dashboard" });
  }
});

// GET /api/stats/progress?tz=&weeks=12
router.get("/progress", async (req, res) => {
  const parsed = z.object({ tz: tzSchema, weeks: z.coerce.number().int().min(4).max(52).default(12) }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }
  try {
    const userId = req.userId as string;
    const { tz, weeks: weekCount } = parsed.data;
    const currentWeek = weekOf(localDay(new Date(), tz));
    const firstWeek = currentWeek - weekCount + 1;
    const from = dayStart(mondayOf(firstWeek), tz);

    const [totals, sessions, exerciseRows, firstWorkout] = await Promise.all([
      prisma.$queryRaw<{ sets: bigint; reps: bigint | null; volume: Prisma.Decimal | null }[]>`
        SELECT COUNT(*) AS sets, SUM(ss.reps) AS reps, SUM(COALESCE(ss.weight_kg, 0) * COALESCE(ss.reps, 0)) AS volume
        FROM session_sets ss
        JOIN session_exercises se ON se.id = ss.session_exercise_id
        JOIN workout_sessions ws ON ws.id = se.session_id
        WHERE ws.user_id = ${userId}::uuid AND ws.status = 'COMPLETED' AND ss.is_completed`,
      prisma.workoutSession.findMany({
        where: { userId, status: "COMPLETED", startedAt: { gte: from } },
        select: {
          startedAt: true,
          durationSeconds: true,
          exercises: {
            select: {
              exercise: { select: { primaryMuscles: true } },
              sets: { where: { isCompleted: true }, select: { weightKg: true, reps: true, setType: true } },
            },
          },
        },
      }),
      prisma.sessionExercise.groupBy({
        by: ["exerciseId"],
        where: { session: { userId, status: "COMPLETED" } },
        _count: { _all: true },
        orderBy: { _count: { exerciseId: "desc" } },
        take: 12,
      }),
      prisma.workoutSession.aggregate({ where: { userId, status: "COMPLETED" }, _count: { _all: true }, _sum: { durationSeconds: true }, _min: { startedAt: true } }),
    ]);

    // Week by week
    const weeks = Array.from({ length: weekCount }, (_, i) => ({
      start: dayText(mondayOf(firstWeek + i)),
      workouts: 0,
      volumeKg: 0,
      sets: 0,
      seconds: 0,
    }));
    const muscles = new Map<string, number>();
    for (const session of sessions) {
      const index = weekOf(localDay(session.startedAt, tz)) - firstWeek;
      const week = weeks[index];
      if (!week) continue;
      const sets = session.exercises.flatMap((item) => item.sets);
      week.workouts++;
      week.volumeKg = round2(week.volumeKg + volumeOf(sets));
      week.sets += sets.length;
      week.seconds += session.durationSeconds ?? 0;
      // Muscles: working sets (no warm-ups) of each exercise count for its main muscle
      for (const item of session.exercises) {
        const muscle = item.exercise.primaryMuscles[0];
        const working = item.sets.filter((set) => set.setType !== "WARMUP").length;
        if (muscle && working > 0) muscles.set(muscle, (muscles.get(muscle) ?? 0) + working);
      }
    }

    const names = await prisma.exercise.findMany({
      where: { id: { in: exerciseRows.map((row) => row.exerciseId) } },
      select: { id: true, name: true, equipment: true },
    });

    const total = totals[0];
    res.json({
      totals: {
        workouts: firstWorkout._count._all,
        seconds: firstWorkout._sum.durationSeconds ?? 0,
        sets: Number(total?.sets ?? 0),
        reps: Number(total?.reps ?? 0),
        volumeKg: round2(Number(total?.volume ?? 0)),
        since: firstWorkout._min.startedAt?.toISOString() ?? null,
      },
      weeks,
      muscles: [...muscles.entries()].sort((a, b) => b[1] - a[1]).map(([muscle, sets]) => ({ muscle, sets })),
      exercises: exerciseRows
        .map((row) => {
          const info = names.find((item) => item.id === row.exerciseId);
          return info ? { id: info.id, name: info.name, bodyOnly: info.equipment === "body only", sessions: row._count._all } : null;
        })
        .filter((item) => item !== null),
    });
  } catch (error) {
    console.error("GET /api/stats/progress failed:", error);
    res.status(500).json({ error: "Could not load your progress" });
  }
});

export default router;
