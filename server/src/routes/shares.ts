import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { programAccess, routineAccess } from "../lib/access.js";
import { postMessage } from "../lib/chat.js";
import { prisma } from "../lib/prisma.js";
import { MAX_PROGRAMS_PER_USER, MAX_ROUTINES_PER_USER } from "../lib/routineInput.js";
import { routineCopySelect } from "../lib/routineShape.js";
import { blockedIdsFor, isBlockedEitherWay, publicUserSelect, sortedPair, UUID_RE } from "../lib/social.js";

const router = Router();

const MAX_RECIPIENTS = 20;

const sendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You are sharing too much. Please try again later." },
});

// ---- The frozen copy stored in shares.snapshot ----
type SnapSet = {
  setType: "NORMAL" | "WARMUP" | "DROP";
  targetWeightKg: number | null;
  repMode: "REPS" | "RANGE";
  targetReps: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
};
type SnapExercise = { exerciseId: string; notes: string | null; restSeconds: number; sets: SnapSet[] };
type SnapRoutine = { name: string; description: string | null; imageKey: string | null; exercises: SnapExercise[] };
type Snapshot = { name: string; description: string | null; imageKey: string | null; routines: SnapRoutine[] };

type RoutineCopyRow = Prisma.RoutineGetPayload<{ select: typeof routineCopySelect }>;

function snapRoutine(row: RoutineCopyRow): SnapRoutine {
  return {
    name: row.name,
    description: row.description,
    imageKey: row.imageKey,
    exercises: row.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      notes: exercise.notes,
      restSeconds: exercise.restSeconds,
      sets: exercise.sets.map((set) => ({
        setType: set.setType,
        targetWeightKg: null, // weights are personal: a shared template only keeps sets, types and reps
        repMode: set.repMode,
        targetReps: set.targetReps,
        targetRepsMin: set.targetRepsMin,
        targetRepsMax: set.targetRepsMax,
      })),
    })),
  };
}

const sendSchema = z.object({
  kind: z.enum(["PROGRAM", "ROUTINE"]),
  itemId: z.string().regex(UUID_RE, "Invalid id"),
  recipientIds: z
    .array(z.string().regex(UUID_RE, "Invalid id"))
    .min(1, "Choose at least one friend")
    .max(MAX_RECIPIENTS, `You can share with at most ${MAX_RECIPIENTS} friends at once`),
});

// POST /api/shares  { kind, itemId, recipientIds[] }  -> { sent }
router.post("/", sendLimiter, async (req, res) => {
  const parsed = sendSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }

  try {
    const me = req.userId as string;
    const { kind, itemId } = parsed.data;
    const recipientIds = [...new Set(parsed.data.recipientIds)];

    // Only things the user owns can be shared (ready-made ones are already in everyone's app)
    const access = kind === "PROGRAM" ? await programAccess(itemId, me) : await routineAccess(itemId, me);
    if (access !== "owned") {
      res.status(access === "readonly" ? 403 : 404).json({
        error: access === "readonly" ? "Ready-made items are already available to everyone" : "Item not found",
      });
      return;
    }

    // Every recipient must be an accepted friend (and not blocked)
    const pairs = recipientIds.filter((id) => id !== me).map((id) => sortedPair(me, id));
    const friendRows = pairs.length
      ? await prisma.friendship.findMany({
          where: { status: "ACCEPTED", OR: pairs },
          select: { userAId: true, userBId: true },
        })
      : [];
    const friendIds = new Set(friendRows.map((row) => (row.userAId === me ? row.userBId : row.userAId)));
    const blocked = new Set(await blockedIdsFor(me));
    if (recipientIds.length === 0 || recipientIds.some((id) => !friendIds.has(id) || blocked.has(id))) {
      res.status(403).json({ error: "You can only share with your friends" });
      return;
    }

    let snapshot: Snapshot;
    let title: string;
    if (kind === "PROGRAM") {
      const program = await prisma.program.findUniqueOrThrow({
        where: { id: itemId },
        select: {
          name: true,
          description: true,
          imageKey: true,
          routines: { where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: routineCopySelect },
        },
      });
      snapshot = { name: program.name, description: program.description, imageKey: program.imageKey, routines: program.routines.map(snapRoutine) };
      title = program.name;
    } else {
      const routine = await prisma.routine.findUniqueOrThrow({ where: { id: itemId }, select: routineCopySelect });
      snapshot = { name: routine.name, description: routine.description, imageKey: routine.imageKey, routines: [snapRoutine(routine)] };
      title = routine.name;
    }

    // Each share also shows up as a card in the chat with that friend
    await prisma.$transaction(async (tx) => {
      for (const recipientId of recipientIds) {
        const share = await tx.share.create({
          data: { senderId: me, recipientId, kind, title, snapshot: snapshot as unknown as Prisma.InputJsonValue },
          select: { id: true },
        });
        await postMessage(tx, me, recipientId, { kind: "SHARE", shareId: share.id });
      }
    });

    res.status(201).json({ sent: recipientIds.length });
  } catch (error) {
    console.error("POST /api/shares failed:", error);
    res.status(500).json({ error: "Could not share" });
  }
});

// GET /api/shares/inbox  -> what friends sent to the user (newest first)
router.get("/inbox", async (req, res) => {
  try {
    const me = req.userId as string;
    const blocked = await blockedIdsFor(me);

    const rows = await prisma.share.findMany({
      where: { recipientId: me, ...(blocked.length ? { senderId: { notIn: blocked } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        kind: true,
        title: true,
        createdAt: true,
        savedAt: true,
        snapshot: true,
        sender: { select: publicUserSelect },
      },
    });

    const items = rows.map(({ snapshot, savedAt, ...row }) => ({
      ...row,
      saved: savedAt !== null,
      routineCount: ((snapshot as unknown as Snapshot).routines ?? []).length,
    }));

    res.json({ items, unsaved: items.filter((item) => !item.saved).length });
  } catch (error) {
    console.error("GET /api/shares/inbox failed:", error);
    res.status(500).json({ error: "Could not load shared items" });
  }
});

// The share, if the user is its sender or recipient and nobody blocked anybody
async function findShare(id: string, me: string) {
  if (!UUID_RE.test(id)) return null;
  const share = await prisma.share.findUnique({ where: { id } });
  if (!share || (share.senderId !== me && share.recipientId !== me)) return null;
  const other = share.senderId === me ? share.recipientId : share.senderId;
  if (await isBlockedEitherWay(me, other)) return null;
  return share;
}

// GET /api/shares/:id  -> the shared content with exercise names, for the preview screen
router.get("/:id", async (req, res) => {
  try {
    const me = req.userId as string;
    const share = await findShare(req.params.id, me);
    if (!share) {
      res.status(404).json({ error: "Shared item not found" });
      return;
    }

    const snapshot = share.snapshot as unknown as Snapshot;
    const ids = [...new Set(snapshot.routines.flatMap((routine) => routine.exercises.map((exercise) => exercise.exerciseId)))];
    const known = ids.length
      ? await prisma.exercise.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, equipment: true } })
      : [];
    const byId = new Map(known.map((exercise) => [exercise.id, exercise]));

    const sender = await prisma.user.findUnique({ where: { id: share.senderId }, select: publicUserSelect });

    res.json({
      id: share.id,
      kind: share.kind,
      sender,
      isMine: share.senderId === me,
      createdAt: share.createdAt,
      saved: share.savedAt !== null,
      content: {
        name: snapshot.name,
        description: snapshot.description,
        imageKey: snapshot.imageKey,
        routines: snapshot.routines.map((routine) => ({
          name: routine.name,
          description: routine.description,
          exercises: routine.exercises
            .filter((exercise) => byId.has(exercise.exerciseId))
            .map((exercise) => ({
              exerciseId: exercise.exerciseId,
              name: byId.get(exercise.exerciseId)?.name ?? "",
              equipment: byId.get(exercise.exerciseId)?.equipment ?? null,
              notes: exercise.notes,
              restSeconds: exercise.restSeconds,
              sets: exercise.sets.map((set) => ({ ...set, targetWeightKg: null })),
            })),
        })),
      },
    });
  } catch (error) {
    console.error("GET /api/shares/:id failed:", error);
    res.status(500).json({ error: "Could not load the shared item" });
  }
});

// POST /api/shares/:id/save  -> adds a copy to the recipient's own library -> { kind, id }
// It can be saved again later (for example after the first copy was deleted); each save makes a new copy.
router.post("/:id/save", async (req, res) => {
  try {
    const me = req.userId as string;
    const share = await findShare(req.params.id, me);
    if (!share || share.recipientId !== me) {
      res.status(404).json({ error: "Shared item not found" });
      return;
    }
    const snapshot = share.snapshot as unknown as Snapshot;

    // Skip exercises that no longer exist in the library
    const ids = [...new Set(snapshot.routines.flatMap((routine) => routine.exercises.map((exercise) => exercise.exerciseId)))];
    const known = new Set(
      (ids.length ? await prisma.exercise.findMany({ where: { id: { in: ids } }, select: { id: true } }) : []).map((exercise) => exercise.id)
    );

    const routineCreate = (routine: SnapRoutine, sortOrder: number) => ({
      ownerId: me,
      name: routine.name,
      description: routine.description,
      imageKey: routine.imageKey,
      sortOrder,
      exercises: {
        create: routine.exercises
          .filter((exercise) => known.has(exercise.exerciseId))
          .map((exercise, index) => ({
            exerciseId: exercise.exerciseId,
            sortOrder: index,
            notes: exercise.notes,
            restSeconds: exercise.restSeconds,
            sets: {
              create: exercise.sets.map((set, setIndex) => ({
                setOrder: setIndex + 1,
                setType: set.setType,
                targetWeightKg: null,
                repMode: set.repMode,
                targetReps: set.targetReps,
                targetRepsMin: set.targetRepsMin,
                targetRepsMax: set.targetRepsMax,
              })),
            },
          })),
      },
    });

    const [programCount, routineCount] = await Promise.all([
      prisma.program.count({ where: { ownerId: me, deletedAt: null } }),
      prisma.routine.count({ where: { ownerId: me, deletedAt: null } }),
    ]);

    let createdId: string;
    if (share.kind === "PROGRAM") {
      if (programCount >= MAX_PROGRAMS_PER_USER) {
        res.status(400).json({ error: `You can have at most ${MAX_PROGRAMS_PER_USER} programs` });
        return;
      }
      if (routineCount + snapshot.routines.length > MAX_ROUTINES_PER_USER) {
        res.status(400).json({ error: `You can have at most ${MAX_ROUTINES_PER_USER} routines` });
        return;
      }
      const last = await prisma.program.aggregate({ where: { ownerId: me, deletedAt: null }, _max: { sortOrder: true } });
      const program = await prisma.program.create({
        data: {
          ownerId: me,
          name: snapshot.name,
          description: snapshot.description,
          imageKey: snapshot.imageKey,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
          routines: { create: snapshot.routines.map((routine, index) => routineCreate(routine, index)) },
        },
        select: { id: true },
      });
      createdId = program.id;
    } else {
      if (routineCount >= MAX_ROUTINES_PER_USER) {
        res.status(400).json({ error: `You can have at most ${MAX_ROUTINES_PER_USER} routines` });
        return;
      }
      const last = await prisma.routine.aggregate({ where: { ownerId: me, programId: null, deletedAt: null }, _max: { sortOrder: true } });
      const routine = await prisma.routine.create({
        data: routineCreate(snapshot.routines[0], (last._max.sortOrder ?? -1) + 1),
        select: { id: true },
      });
      createdId = routine.id;
    }

    // savedAt keeps the time of the first save (shown as "saved" in the chat)
    await prisma.share.updateMany({ where: { id: share.id, savedAt: null }, data: { savedAt: new Date() } });

    res.status(201).json({ kind: share.kind, id: createdId });
  } catch (error) {
    console.error("POST /api/shares/:id/save failed:", error);
    res.status(500).json({ error: "Could not add it to your library" });
  }
});

// DELETE /api/shares/:id  -> removes it from the inbox (recipient) or takes it back (sender)
router.delete("/:id", async (req, res) => {
  try {
    const share = await findShare(req.params.id, req.userId as string);
    if (!share) {
      res.status(404).json({ error: "Shared item not found" });
      return;
    }
    await prisma.share.delete({ where: { id: share.id } });
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/shares/:id failed:", error);
    res.status(500).json({ error: "Could not remove it" });
  }
});

export default router;