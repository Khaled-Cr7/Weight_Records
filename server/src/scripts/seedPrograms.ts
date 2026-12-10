import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../lib/prisma.js";

type ProgramData = {
  key: string;
  name: string;
  description: string;
  imageKey: string;
  routines: {
    name: string;
    description?: string;
    exercises: { exerciseId: string; name: string; sets: number; reps: string; rest?: number; warmup?: number }[];
  }[];
};

// "8-10" becomes a range, "12" becomes a single target
function parseReps(text: string) {
  const range = /^(\d+)\s*-\s*(\d+)$/.exec(text.trim());
  if (range) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    if (min > max) throw new Error(`Rep range is backwards: "${text}"`);
    return { repMode: "RANGE" as const, targetReps: null, targetRepsMin: min, targetRepsMax: max };
  }

  if (/^\d+$/.test(text.trim())) {
    return { repMode: "REPS" as const, targetReps: Number(text), targetRepsMin: null, targetRepsMax: null };
  }

  throw new Error(`Unsupported reps value: "${text}"`);
}

async function main() {
  const filePath = path.resolve(process.cwd(), "data/programs.json");
  const programs: ProgramData[] = JSON.parse(await readFile(filePath, "utf-8"));

  // Every exercise id in the file must exist in the database
  const wantedIds = [
    ...new Set(programs.flatMap((p) => p.routines.flatMap((r) => r.exercises.map((e) => e.exerciseId)))),
  ];
  const found = await prisma.exercise.findMany({
    where: { id: { in: wantedIds } },
    select: { id: true },
  });
  const foundIds = new Set(found.map((e) => e.id));
  const missing = wantedIds.filter((id) => !foundIds.has(id));
  if (missing.length > 0) {
    throw new Error(`These exercise ids are not in the database (run seed:exercises first?): ${missing.join(", ")}`);
  }

  // The sets of one exercise: optional warm-up sets (12 reps) first, then the working sets
  const setsFor = (exercise: ProgramData["routines"][number]["exercises"][number]) => {
    const reps = parseReps(exercise.reps);
    const warmups = Array.from({ length: exercise.warmup ?? 0 }, () => ({
      setType: "WARMUP" as const,
      repMode: "REPS" as const,
      targetReps: 12,
      targetRepsMin: null,
      targetRepsMax: null,
    }));
    const working = Array.from({ length: exercise.sets }, () => ({ setType: "NORMAL" as const, ...reps }));
    return [...warmups, ...working].map((set, i) => ({ setOrder: i + 1, ...set }));
  };

  const exercisesFor = (routine: ProgramData["routines"][number]) =>
    routine.exercises.map((exercise, exerciseIndex) => ({
      exerciseId: exercise.exerciseId,
      sortOrder: exerciseIndex,
      restSeconds: exercise.rest ?? 90,
      sets: { create: setsFor(exercise) },
    }));

  // Update the ready-made programs (owner = nobody) in place, matched by position, so their ids stay the
  // same (users' copies keep their link to the original). Users' own programs are not touched.
  await prisma.$transaction(
    async (tx) => {
      const existing = await tx.program.findMany({
        where: { ownerId: null, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          routines: { where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } },
        },
      });

      for (const [programIndex, program] of programs.entries()) {
        const old = existing[programIndex];
        const details = { name: program.name, description: program.description, imageKey: program.imageKey, sortOrder: programIndex };

        if (!old) {
          await tx.program.create({
            data: {
              ...details,
              routines: {
                create: program.routines.map((routine, routineIndex) => ({
                  name: routine.name,
                  description: routine.description ?? null,
                  sortOrder: routineIndex,
                  exercises: { create: exercisesFor(routine) },
                })),
              },
            },
          });
          continue;
        }

        await tx.program.update({ where: { id: old.id }, data: details });

        for (const [routineIndex, routine] of program.routines.entries()) {
          const oldRoutine = old.routines[routineIndex];
          const routineDetails = { name: routine.name, description: routine.description ?? null, sortOrder: routineIndex };
          if (oldRoutine) {
            await tx.routineExercise.deleteMany({ where: { routineId: oldRoutine.id } });
            await tx.routine.update({
              where: { id: oldRoutine.id },
              data: { ...routineDetails, exercises: { create: exercisesFor(routine) } },
            });
          } else {
            await tx.routine.create({
              data: { ...routineDetails, programId: old.id, exercises: { create: exercisesFor(routine) } },
            });
          }
        }

        // Routines no longer in the file are hidden, not deleted
        const extra = old.routines.slice(program.routines.length).map((routine) => routine.id);
        if (extra.length > 0) await tx.routine.updateMany({ where: { id: { in: extra } }, data: { deletedAt: new Date() } });
      }

      const extraPrograms = existing.slice(programs.length).map((program) => program.id);
      if (extraPrograms.length > 0) {
        await tx.program.updateMany({ where: { id: { in: extraPrograms } }, data: { deletedAt: new Date() } });
        await tx.routine.updateMany({ where: { programId: { in: extraPrograms } }, data: { deletedAt: new Date() } });
      }
    },
    { timeout: 60000 }
  );

  const [programCount, routineCount, exerciseCount, setCount] = await Promise.all([
    prisma.program.count({ where: { ownerId: null, deletedAt: null } }),
    prisma.routine.count({ where: { ownerId: null, deletedAt: null } }),
    prisma.routineExercise.count({ where: { routine: { ownerId: null, deletedAt: null } } }),
    prisma.routineSet.count({ where: { routineExercise: { routine: { ownerId: null, deletedAt: null } } } }),
  ]);

  console.log(
    `Ready-made programs: ${programCount}, routines: ${routineCount}, exercises: ${exerciseCount}, sets: ${setCount}`
  );
}

main()
  .catch((error) => {
    console.error("Program seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });