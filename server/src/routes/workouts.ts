import { Router, type Response } from "express";
import { Prisma } from "../../generated/prisma/client.js";
import { routineAccess } from "../lib/access.js";
import { prisma } from "../lib/prisma.js";
import { firstIssue, MAX_EXERCISES_PER_ROUTINE } from "../lib/routineInput.js";
import { isUuid, routineDetailSelect } from "../lib/routineShape.js";
import {
  MAX_EXERCISES_PER_WORKOUT,
  MAX_SETS_PER_EXERCISE,
  workoutExerciseAddSchema,
  workoutExerciseUpdateSchema,
  workoutFinishSchema,
  workoutSetAddSchema,
  workoutSetUpdateSchema,
  workoutStartSchema,
  workoutUpdateSchema,
} from "../lib/workoutInput.js";
import { toSetShape, toWorkoutDetail, workoutDetailSelect } from "../lib/workoutShape.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();
router.use(requireAuth);

const NOT_FOUND = "Workout not found";

// The user's workout with this id, or null (someone else's workout counts as missing)
async function findWorkout(id: string, userId: string) {
  if (!isUuid(id)) return null;
  return prisma.workoutSession.findFirst({ where: { id, userId }, select: { id: true, status: true, startedAt: true } });
}

// Sends the error response when the workout is missing or already finished. Returns true when it answered.
async function requireInProgress(res: Response, id: string, userId: string): Promise<boolean> {
  const workout = await findWorkout(id, userId);
  if (!workout) {
    res.status(404).json({ error: NOT_FOUND });
    return true;
  }
  if (workout.status !== "IN_PROGRESS") {
    res.status(409).json({ error: "This workout is already finished" });
    return true;
  }
  return false;
}

// Like requireInProgress, but a finished (COMPLETED) workout can be edited too. Returns the status, or null when it answered.
async function requireEditable(res: Response, id: string, userId: string): Promise<"IN_PROGRESS" | "COMPLETED" | null> {
  const workout = await findWorkout(id, userId);
  if (!workout) {
    res.status(404).json({ error: NOT_FOUND });
    return null;
  }
  if (workout.status !== "IN_PROGRESS" && workout.status !== "COMPLETED") {
    res.status(409).json({ error: "This workout can't be edited" });
    return null;
  }
  return workout.status;
}

async function sendDetail(res: Response, userId: string, id: string, status = 200) {
  const row = await prisma.workoutSession.findFirst({ where: { id, userId }, select: workoutDetailSelect });
  if (!row) {
    res.status(404).json({ error: NOT_FOUND });
    return;
  }
  res.status(status).json(await toWorkoutDetail(userId, row));
}

// GET /api/workouts/stats/exercise/:exerciseId  -> the user's records and recent sessions for one exercise
router.get("/stats/exercise/:exerciseId", async (req, res) => {
  try {
    const userId = req.userId as string;
    const exerciseId = req.params.exerciseId;
    if (exerciseId.length > 100) {
      res.status(400).json({ error: "Invalid exercise" });
      return;
    }

    const where = { exerciseId, session: { userId, status: "COMPLETED" as const } };
    const [totalSessions, recent, working] = await Promise.all([
      prisma.sessionExercise.count({ where }),
      prisma.sessionExercise.findMany({
        where,
        orderBy: { session: { finishedAt: "desc" } },
        take: 20,
        select: {
          session: { select: { id: true, name: true, startedAt: true, finishedAt: true } },
          sets: { where: { isCompleted: true }, orderBy: { setOrder: "asc" }, select: { setType: true, weightKg: true, reps: true } },
        },
      }),
      // Records ignore warm-up sets
      prisma.sessionSet.findMany({
        where: { isCompleted: true, setType: { not: "WARMUP" }, reps: { not: null }, sessionExercise: where },
        select: { weightKg: true, reps: true, sessionExercise: { select: { session: { select: { finishedAt: true, startedAt: true } } } } },
      }),
    ]);

    type Entry = { weightKg: number | null; reps: number; date: string };
    const entries: Entry[] = working.map((set) => ({
      weightKg: set.weightKg === null ? null : Number(set.weightKg),
      reps: set.reps as number,
      date: (set.sessionExercise.session.finishedAt ?? set.sessionExercise.session.startedAt).toISOString(),
    }));

    const best = (score: (entry: Entry) => number) => {
      let top: Entry | null = null;
      let topScore = -Infinity;
      for (const entry of entries) {
        const value = score(entry);
        if (value > topScore) {
          top = entry;
          topScore = value;
        }
      }
      return top;
    };
    const weighted = entries.filter((entry) => (entry.weightKg ?? 0) > 0);
    const round2 = (value: number) => Math.round(value * 100) / 100;
    const heaviest = weighted.length ? best((entry) => (entry.weightKg ?? 0) * 1000 + entry.reps) : null;
    const strongest = weighted.length ? best((entry) => (entry.weightKg ?? 0) * (1 + entry.reps / 30)) : null;

    res.json({
      totalSessions,
      records: {
        heaviest: heaviest && weighted.includes(heaviest) ? heaviest : null,
        mostReps: best((entry) => entry.reps * 10000 + (entry.weightKg ?? 0)),
        bestVolumeSet: weighted.length ? best((entry) => (entry.weightKg ?? 0) * entry.reps) : null,
        estimatedOneRepMaxKg: strongest ? round2((strongest.weightKg ?? 0) * (1 + strongest.reps / 30)) : null,
      },
      sessions: recent.map((item) => ({
        id: item.session.id,
        name: item.session.name,
        date: (item.session.finishedAt ?? item.session.startedAt).toISOString(),
        sets: item.sets.map((set) => ({ setType: set.setType, weightKg: set.weightKg === null ? null : Number(set.weightKg), reps: set.reps })),
      })),
    });
  } catch (error) {
    console.error("GET exercise stats failed:", error);
    res.status(500).json({ error: "Could not load your exercise history" });
  }
});

// GET /api/workouts/active  -> the workout in progress, or { workout: null }
router.get("/active", async (req, res) => {
  try {
    const userId = req.userId as string;
    const active = await prisma.workoutSession.findFirst({ where: { userId, status: "IN_PROGRESS" }, select: { id: true } });
    if (!active) {
      res.json({ workout: null });
      return;
    }
    const row = await prisma.workoutSession.findFirstOrThrow({ where: { id: active.id }, select: workoutDetailSelect });
    res.json({ workout: await toWorkoutDetail(userId, row) });
  } catch (error) {
    console.error("GET /api/workouts/active failed:", error);
    res.status(500).json({ error: "Could not load the workout" });
  }
});

// GET /api/workouts  -> finished workouts (newest first by default)
// Filters: q (workout name, note or exercise name), from / to (ISO dates), muscle, hasNote=1, order=oldest
router.get("/", async (req, res) => {
  try {
    const userId = req.userId as string;
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 100) : "");
    const date = (value: unknown) => {
      const time = typeof value === "string" ? Date.parse(value) : NaN;
      return Number.isNaN(time) ? null : new Date(time);
    };
    const q = text(req.query.q);
    const muscle = text(req.query.muscle).toLowerCase();
    const from = date(req.query.from);
    const to = date(req.query.to);

    const where: Prisma.WorkoutSessionWhereInput = {
      userId,
      status: "COMPLETED",
      ...(from || to ? { startedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      ...(req.query.hasNote === "1" ? { notes: { not: null } } : {}),
      ...(muscle ? { exercises: { some: { exercise: { primaryMuscles: { has: muscle } } } } } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { notes: { contains: q, mode: "insensitive" } },
              { exercises: { some: { exercise: { name: { contains: q, mode: "insensitive" } } } } },
            ],
          }
        : {}),
    };

    const [total, rows, allSets, durations] = await Promise.all([
      prisma.workoutSession.count({ where }),
      prisma.workoutSession.findMany({
        where,
        orderBy: { startedAt: req.query.order === "oldest" ? "asc" : "desc" },
        take: limit,
        skip: offset,
        select: {
          id: true,
          name: true,
          notes: true,
          startedAt: true,
          finishedAt: true,
          durationSeconds: true,
          exercises: {
            orderBy: { sortOrder: "asc" },
            select: {
              exercise: { select: { name: true, primaryMuscles: true } },
              sets: { where: { isCompleted: true }, select: { weightKg: true, reps: true } },
            },
          },
        },
      }),
      // Totals for everything that matches the filters (not only this page)
      prisma.sessionSet.findMany({
        where: { isCompleted: true, sessionExercise: { session: where } },
        select: { weightKg: true, reps: true },
      }),
      prisma.workoutSession.aggregate({ where, _sum: { durationSeconds: true } }),
    ]);

    const volumeOf = (sets: { weightKg: Prisma.Decimal | null; reps: number | null }[]) =>
      Math.round(sets.reduce((sum, set) => sum + Number(set.weightKg ?? 0) * (set.reps ?? 0), 0) * 100) / 100;

    res.json({
      total,
      summary: {
        workouts: total,
        totalSeconds: durations._sum.durationSeconds ?? 0,
        totalSets: allSets.length,
        volumeKg: volumeOf(allSets),
      },
      items: rows.map((row) => {
        const sets = row.exercises.flatMap((item) => item.sets);

        // The muscles trained most in this workout (by number of sets)
        const muscleSets = new Map<string, number>();
        for (const item of row.exercises) {
          for (const name of item.exercise.primaryMuscles.slice(0, 1)) {
            muscleSets.set(name, (muscleSets.get(name) ?? 0) + item.sets.length);
          }
        }
        const muscles = [...muscleSets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);

        return {
          id: row.id,
          name: row.name,
          notes: row.notes,
          startedAt: row.startedAt,
          finishedAt: row.finishedAt,
          durationSeconds: row.durationSeconds,
          exerciseNames: row.exercises.map((item) => item.exercise.name),
          muscles,
          setCount: sets.length,
          volumeKg: volumeOf(sets),
        };
      }),
    });
  } catch (error) {
    console.error("GET /api/workouts failed:", error);
    res.status(500).json({ error: "Could not load workouts" });
  }
});

// POST /api/workouts  -> start a workout: empty, or from one of the user's own routines
router.post("/", async (req, res) => {
  const parsed = workoutStartSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: firstIssue(parsed.error) });
    return;
  }

  try {
    const userId = req.userId as string;
    const { routineId, name } = parsed.data;

    let routineName: string | null = null;
    let exercises: Prisma.SessionExerciseUncheckedCreateWithoutSessionInput[] = [];

    if (routineId) {
      const access = await routineAccess(routineId, userId);
      if (access === "missing") {
        res.status(404).json({ error: "Routine not found" });
        return;
      }
      if (access === "readonly") {
        res.status(403).json({ error: "Add this routine to your own routines before starting it" });
        return;
      }

      const routine = await prisma.routine.findFirstOrThrow({ where: { id: routineId }, select: routineDetailSelect });
      routineName = routine.name;
      exercises = routine.exercises.map((item, index) => ({
        exerciseId: item.exercise.id,
        sourceRoutineExerciseId: item.id,
        sortOrder: index,
        notes: item.notes,
        restSeconds: item.restSeconds ?? 90,
        sets: {
          create: item.sets.map((set, setIndex) => ({
            sourceRoutineSetId: set.id,
            setOrder: setIndex + 1,
            setType: set.setType,
            repMode: set.repMode,
            targetRepsMin: set.repMode === "RANGE" ? set.targetRepsMin : null,
            targetRepsMax: set.repMode === "RANGE" ? set.targetRepsMax : null,
          })),
        },
      }));
    }

    try {
      const created = await prisma.workoutSession.create({
        data: {
          userId,
          sourceRoutineId: routineId ?? null,
          name: name ?? routineName ?? "Workout",
          exercises: { create: exercises },
        },
        select: { id: true },
      });
      await sendDetail(res, userId, created.id, 201);
    } catch (error) {
      // The database allows only one workout in progress per user
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const active = await prisma.workoutSession.findFirst({ where: { userId, status: "IN_PROGRESS" }, select: { id: true } });
        res.status(409).json({ error: "You already have a workout in progress", activeId: active?.id ?? null });
        return;
      }
      throw error;
    }
  } catch (error) {
    console.error("POST /api/workouts failed:", error);
    res.status(500).json({ error: "Could not start the workout" });
  }
});

// GET /api/workouts/:id
router.get("/:id", async (req, res) => {
  try {
    const userId = req.userId as string;
    if (!(await findWorkout(req.params.id, userId))) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }
    await sendDetail(res, userId, req.params.id);
  } catch (error) {
    console.error("GET /api/workouts/:id failed:", error);
    res.status(500).json({ error: "Could not load the workout" });
  }
});

// PATCH /api/workouts/:id  -> rename, or change the notes
router.patch("/:id", async (req, res) => {
  const parsed = workoutUpdateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: firstIssue(parsed.error) });
    return;
  }

  try {
    const userId = req.userId as string;
    if (!(await findWorkout(req.params.id, userId))) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }
    const { name, notes } = parsed.data;
    await prisma.workoutSession.update({
      where: { id: req.params.id },
      data: { ...(name !== undefined ? { name } : {}), ...(notes !== undefined ? { notes: notes?.trim() ? notes.trim() : null } : {}) },
    });
    await sendDetail(res, userId, req.params.id);
  } catch (error) {
    console.error("PATCH /api/workouts/:id failed:", error);
    res.status(500).json({ error: "Could not update the workout" });
  }
});

// DELETE /api/workouts/:id  -> delete a workout for good (finished or not)
router.delete("/:id", async (req, res) => {
  try {
    const userId = req.userId as string;
    if (!(await findWorkout(req.params.id, userId))) {
      res.status(404).json({ error: NOT_FOUND });
      return;
    }
    await prisma.workoutSession.delete({ where: { id: req.params.id } });
    res.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/workouts/:id failed:", error);
    res.status(500).json({ error: "Could not delete the workout" });
  }
});

// POST /api/workouts/:id/exercises  -> add an exercise (with one empty set) to a workout in progress
router.post("/:id/exercises", async (req, res) => {
  const parsed = workoutExerciseAddSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: firstIssue(parsed.error) });
    return;
  }

  try {
    const userId = req.userId as string;
    const id = req.params.id;
    if (await requireInProgress(res, id, userId)) return;

    const exercise = await prisma.exercise.findUnique({ where: { id: parsed.data.exerciseId }, select: { id: true } });
    if (!exercise) {
      res.status(400).json({ error: `Unknown exercise: ${parsed.data.exerciseId}` });
      return;
    }

    const last = await prisma.sessionExercise.aggregate({ where: { sessionId: id }, _max: { sortOrder: true }, _count: true });
    if (last._count >= MAX_EXERCISES_PER_WORKOUT) {
      res.status(400).json({ error: `A workout can have at most ${MAX_EXERCISES_PER_WORKOUT} exercises` });
      return;
    }

    // New exercises start with the rest time the user chose in Settings
    const settings = await prisma.userSettings.findUnique({ where: { userId }, select: { defaultRestSeconds: true } });
    await prisma.sessionExercise.create({
      data: {
        sessionId: id,
        exerciseId: exercise.id,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        restSeconds: settings?.defaultRestSeconds ?? 90,
        sets: { create: [{ setOrder: 1 }] },
      },
    });
    await sendDetail(res, userId, id, 201);
  } catch (error) {
    console.error("POST /api/workouts/:id/exercises failed:", error);
    res.status(500).json({ error: "Could not add the exercise" });
  }
});

// Finds an exercise of the user's workout (in progress or finished); answers 404/409 and returns null otherwise
async function ownedExercise(res: Response, workoutId: string, exerciseId: string, userId: string) {
  const status = await requireEditable(res, workoutId, userId);
  if (!status) return null;
  const found = isUuid(exerciseId)
    ? await prisma.sessionExercise.findFirst({ where: { id: exerciseId, sessionId: workoutId }, select: { id: true } })
    : null;
  if (!found) {
    res.status(404).json({ error: "Exercise not found in this workout" });
    return null;
  }
  return { ...found, status };
}

// PATCH /api/workouts/:id/exercises/:exerciseId  -> rest time or notes
router.patch("/:id/exercises/:exerciseId", async (req, res) => {
  const parsed = workoutExerciseUpdateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: firstIssue(parsed.error) });
    return;
  }

  try {
    const userId = req.userId as string;
    const found = await ownedExercise(res, req.params.id, req.params.exerciseId, userId);
    if (!found) return;

    const { restSeconds, notes } = parsed.data;
    await prisma.sessionExercise.update({
      where: { id: found.id },
      data: {
        ...(restSeconds !== undefined ? { restSeconds } : {}),
        ...(notes !== undefined ? { notes: notes?.trim() ? notes.trim() : null } : {}),
      },
    });
    await sendDetail(res, userId, req.params.id);
  } catch (error) {
    console.error("PATCH exercise failed:", error);
    res.status(500).json({ error: "Could not update the exercise" });
  }
});

// DELETE /api/workouts/:id/exercises/:exerciseId
router.delete("/:id/exercises/:exerciseId", async (req, res) => {
  try {
    const userId = req.userId as string;
    const found = await ownedExercise(res, req.params.id, req.params.exerciseId, userId);
    if (!found) return;

    if (found.status === "COMPLETED") {
      const others = await prisma.sessionExercise.count({ where: { sessionId: req.params.id, id: { not: found.id } } });
      if (others === 0) {
        res.status(400).json({ error: "A workout needs at least one exercise. Delete the workout instead." });
        return;
      }
    }

    await prisma.sessionExercise.delete({ where: { id: found.id } });
    await sendDetail(res, userId, req.params.id);
  } catch (error) {
    console.error("DELETE exercise failed:", error);
    res.status(500).json({ error: "Could not remove the exercise" });
  }
});

// POST /api/workouts/:id/exercises/:exerciseId/sets  -> add a set at the end (copies the last set's rep mode)
router.post("/:id/exercises/:exerciseId/sets", async (req, res) => {
  const parsed = workoutSetAddSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: firstIssue(parsed.error) });
    return;
  }

  try {
    const userId = req.userId as string;
    const found = await ownedExercise(res, req.params.id, req.params.exerciseId, userId);
    if (!found) return;

    const sets = await prisma.sessionSet.findMany({
      where: { sessionExerciseId: found.id },
      orderBy: { setOrder: "desc" },
      take: 1,
      select: { setOrder: true, repMode: true, targetRepsMin: true, targetRepsMax: true, weightKg: true, reps: true },
    });
    const count = await prisma.sessionSet.count({ where: { sessionExerciseId: found.id } });
    if (count >= MAX_SETS_PER_EXERCISE) {
      res.status(400).json({ error: `An exercise can have at most ${MAX_SETS_PER_EXERCISE} sets` });
      return;
    }

    const last = sets[0];
    await prisma.sessionSet.create({
      data: {
        sessionExerciseId: found.id,
        setOrder: (last?.setOrder ?? 0) + 1,
        setType: parsed.data.setType ?? "NORMAL",
        repMode: last?.repMode ?? "REPS",
        targetRepsMin: last?.repMode === "RANGE" ? last.targetRepsMin : null,
        targetRepsMax: last?.repMode === "RANGE" ? last.targetRepsMax : null,
        // A set added to a finished workout is already done, with the same numbers as the set before it
        ...(found.status === "COMPLETED"
          ? { isCompleted: true, completedAt: new Date(), weightKg: last?.weightKg ?? null, reps: last?.reps ?? 1 }
          : {}),
      },
    });
    await sendDetail(res, userId, req.params.id, 201);
  } catch (error) {
    console.error("POST set failed:", error);
    res.status(500).json({ error: "Could not add the set" });
  }
});

// PATCH /api/workouts/:id/sets/:setId  -> type the weight and reps, tick the set, change its type or rep mode
router.patch("/:id/sets/:setId", async (req, res) => {
  const parsed = workoutSetUpdateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: firstIssue(parsed.error) });
    return;
  }

  try {
    const userId = req.userId as string;
    const workoutStatus = await requireEditable(res, req.params.id, userId);
    if (!workoutStatus) return;
    if (workoutStatus === "COMPLETED" && parsed.data.isCompleted === false) {
      res.status(400).json({ error: "Sets of a finished workout stay completed. Delete the set instead." });
      return;
    }

    const current = isUuid(req.params.setId)
      ? await prisma.sessionSet.findFirst({
          where: { id: req.params.setId, sessionExercise: { sessionId: req.params.id } },
        })
      : null;
    if (!current) {
      res.status(404).json({ error: "Set not found" });
      return;
    }

    const body = parsed.data;
    const repMode = body.repMode ?? current.repMode;
    const weightKg = body.weightKg !== undefined ? body.weightKg : current.weightKg === null ? null : Number(current.weightKg);
    const reps = body.reps !== undefined ? body.reps : current.reps;
    const isCompleted = body.isCompleted ?? current.isCompleted;

    let targetRepsMin = body.targetRepsMin !== undefined ? body.targetRepsMin : current.targetRepsMin;
    let targetRepsMax = body.targetRepsMax !== undefined ? body.targetRepsMax : current.targetRepsMax;
    if (repMode === "REPS") {
      targetRepsMin = null;
      targetRepsMax = null;
    } else if (targetRepsMin === null || targetRepsMax === null) {
      res.status(400).json({ error: "A range needs both a minimum and a maximum" });
      return;
    } else if (targetRepsMin > targetRepsMax) {
      res.status(400).json({ error: "Minimum reps can't be above maximum reps" });
      return;
    }

    // A set can only be ticked once its reps are known (a range set must have its reps typed)
    if (isCompleted && reps === null) {
      res.status(400).json({ error: "Enter the reps before completing the set" });
      return;
    }

    const updated = await prisma.sessionSet.update({
      where: { id: current.id },
      data: {
        setType: body.setType ?? current.setType,
        repMode,
        targetRepsMin,
        targetRepsMax,
        weightKg,
        reps,
        isCompleted,
        completedAt: isCompleted ? (current.isCompleted ? current.completedAt : new Date()) : null,
      },
    });
    res.json(toSetShape(updated));
  } catch (error) {
    console.error("PATCH set failed:", error);
    res.status(500).json({ error: "Could not update the set" });
  }
});

// DELETE /api/workouts/:id/sets/:setId
router.delete("/:id/sets/:setId", async (req, res) => {
  try {
    const userId = req.userId as string;
    const workoutStatus = await requireEditable(res, req.params.id, userId);
    if (!workoutStatus) return;

    const current = isUuid(req.params.setId)
      ? await prisma.sessionSet.findFirst({
          where: { id: req.params.setId, sessionExercise: { sessionId: req.params.id } },
          select: { id: true, sessionExerciseId: true },
        })
      : null;
    if (!current) {
      res.status(404).json({ error: "Set not found" });
      return;
    }

    if (workoutStatus === "COMPLETED") {
      const total = await prisma.sessionSet.count({ where: { sessionExercise: { sessionId: req.params.id } } });
      if (total <= 1) {
        res.status(400).json({ error: "A workout needs at least one set. Delete the workout instead." });
        return;
      }
    }

    await prisma.sessionSet.delete({ where: { id: current.id } });
    // A finished workout keeps no exercise without sets
    if (workoutStatus === "COMPLETED") {
      await prisma.sessionExercise.deleteMany({ where: { id: current.sessionExerciseId, sets: { none: {} } } });
    }
    await sendDetail(res, userId, req.params.id);
  } catch (error) {
    console.error("DELETE set failed:", error);
    res.status(500).json({ error: "Could not remove the set" });
  }
});

// POST /api/workouts/:id/finish  -> save the workout (and, if asked, copy what was done into its routine)
router.post("/:id/finish", async (req, res) => {
  const parsed = workoutFinishSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: firstIssue(parsed.error) });
    return;
  }

  try {
    const userId = req.userId as string;
    const id = req.params.id;
    if (await requireInProgress(res, id, userId)) return;

    const session = await prisma.workoutSession.findFirstOrThrow({
      where: { id },
      select: {
        startedAt: true,
        sourceRoutineId: true,
        exercises: {
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            exerciseId: true,
            restSeconds: true,
            notes: true,
            sourceRoutineExercise: {
              select: {
                id: true,
                sets: { select: { id: true, setOrder: true }, orderBy: { setOrder: "asc" } },
              },
            },
            sets: {
              orderBy: { setOrder: "asc" },
              select: {
                id: true,
                isCompleted: true,
                weightKg: true,
                reps: true,
                setType: true,
                repMode: true,
                targetRepsMin: true,
                targetRepsMax: true,
              },
            },
          },
        },
      },
    });

    // The routine this workout came from, if it still exists and belongs to the user
    const routine = session.sourceRoutineId
      ? await prisma.routine.findFirst({
          where: { id: session.sourceRoutineId, ownerId: userId, deletedAt: null },
          select: { id: true, exercises: { select: { id: true, createdAt: true } } },
        })
      : null;

    const completed = session.exercises.flatMap((item) => item.sets).filter((set) => set.isCompleted);
    if (completed.length === 0) {
      res.status(400).json({ error: "Complete at least one set before finishing, or discard the workout" });
      return;
    }

    const now = new Date();
    const durationSeconds = Math.max(1, Math.round((now.getTime() - session.startedAt.getTime()) / 1000));
    let routineUpdated = false;

    await prisma.$transaction(async (tx) => {
      // 1. Routine: it becomes a copy of what was done in the workout
      //    - exercises with completed sets get those sets (type, rep mode, weight, reps) plus the rest time and note
      //    - exercises added during the workout are added to the routine
      //    - exercises removed from the workout are removed from the routine (only ones that existed when it started)
      //    - the order follows the workout
      //    Exercises that were left in the workout but not done stay in the routine as they were.
      if (parsed.data.updateRoutine && routine) {
        let changed = false;
        const inWorkout = new Set(session.exercises.map((item) => item.sourceRoutineExercise?.id).filter((x): x is string => !!x));
        const removedIds = routine.exercises.filter((item) => !inWorkout.has(item.id) && item.createdAt < session.startedAt).map((item) => item.id);
        if (removedIds.length > 0) {
          await tx.routineExercise.deleteMany({ where: { id: { in: removedIds } } });
          changed = true;
        }

        let count = routine.exercises.length - removedIds.length;
        let position = 0;
        for (const item of session.exercises) {
          const source = item.sourceRoutineExercise;
          const done = item.sets.filter((set) => set.isCompleted);
          const setData = (set: (typeof done)[number]) => ({
            setType: set.setType,
            targetWeightKg: set.weightKg,
            repMode: set.repMode,
            targetReps: set.repMode === "REPS" ? set.reps : null,
            targetRepsMin: set.repMode === "RANGE" ? set.targetRepsMin : null,
            targetRepsMax: set.repMode === "RANGE" ? set.targetRepsMax : null,
          });

          if (source) {
            await tx.routineExercise.update({
              where: { id: source.id },
              data: { sortOrder: position++, ...(done.length > 0 ? { restSeconds: item.restSeconds, notes: item.notes } : {}) },
            });
            if (done.length === 0) continue;

            for (let index = 0; index < done.length; index++) {
              const existing = source.sets[index];
              if (existing) {
                await tx.routineSet.update({ where: { id: existing.id }, data: setData(done[index]) });
              } else {
                await tx.routineSet.create({ data: { ...setData(done[index]), routineExerciseId: source.id, setOrder: index + 1 } });
              }
            }
            const extra = source.sets.slice(done.length).map((set) => set.id);
            if (extra.length > 0) await tx.routineSet.deleteMany({ where: { id: { in: extra } } });
            changed = true;
          } else if (done.length > 0 && count < MAX_EXERCISES_PER_ROUTINE) {
            await tx.routineExercise.create({
              data: {
                routineId: routine.id,
                exerciseId: item.exerciseId,
                sortOrder: position++,
                restSeconds: item.restSeconds,
                notes: item.notes,
                sets: { create: done.map((set, index) => ({ ...setData(set), setOrder: index + 1 })) },
              },
            });
            count++;
            changed = true;
          }
        }

        if (changed) await tx.routine.update({ where: { id: routine.id }, data: { updatedAt: now } });
        routineUpdated = changed;
      }

      // 2. The saved workout only keeps what was done
      await tx.sessionSet.deleteMany({ where: { isCompleted: false, sessionExercise: { sessionId: id } } });
      await tx.sessionExercise.deleteMany({ where: { sessionId: id, sets: { none: {} } } });

      // 3. Close the workout
      await tx.workoutSession.update({
        where: { id },
        data: { status: "COMPLETED", finishedAt: now, durationSeconds, routineUpdatedAt: routineUpdated ? now : null },
      });
    });

    const row = await prisma.workoutSession.findFirstOrThrow({ where: { id }, select: workoutDetailSelect });
    const workout = await toWorkoutDetail(userId, row);
    const sets = workout.exercises.flatMap((item) => item.sets);

    res.json({
      workout,
      summary: {
        durationSeconds,
        exerciseCount: workout.exercises.length,
        setCount: sets.length,
        totalReps: sets.reduce((sum, set) => sum + (set.reps ?? 0), 0),
        volumeKg: Math.round(sets.reduce((sum, set) => sum + (set.weightKg ?? 0) * (set.reps ?? 0), 0) * 100) / 100,
        routineUpdated,
      },
    });
  } catch (error) {
    console.error("POST /api/workouts/:id/finish failed:", error);
    res.status(500).json({ error: "Could not finish the workout" });
  }
});

export default router;