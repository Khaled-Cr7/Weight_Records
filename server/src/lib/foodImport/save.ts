import { randomUUID } from "node:crypto";
import { prisma } from "../prisma.js";
import type { ImportedFood } from "./types.js";

const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

const foodData = (food: ImportedFood) => ({
  source: food.source,
  sourceId: food.sourceId,
  name: food.name,
  brand: food.brand,
  category: food.category,
  isGeneric: food.isGeneric,
  popularity: food.popularity,
  kcal: food.kcal,
  protein: food.protein,
  carbs: food.carbs,
  fat: food.fat,
  fiber: food.fiber,
  sugar: food.sugar,
  satFat: food.satFat,
  sodiumMg: food.sodiumMg,
});

// Adds new foods. Foods already in the database are left alone (their ids are used by people's logs),
// unless update is true, which refreshes their values and portions in place.
export async function saveFoods(foods: ImportedFood[], update: boolean): Promise<{ added: number; existing: number; updated: number }> {
  if (foods.length === 0) return { added: 0, existing: 0, updated: 0 };
  const source = foods[0].source;
  const known = new Map((await prisma.food.findMany({ where: { source }, select: { id: true, sourceId: true } })).map((f) => [f.sourceId, f.id]));

  const fresh = foods.filter((f) => !known.has(f.sourceId));
  let added = 0;
  for (const part of chunk(fresh, 1000)) {
    const withIds = part.map((food) => ({ id: randomUUID(), food }));
    await prisma.food.createMany({ data: withIds.map(({ id, food }) => ({ id, ...foodData(food) })) });
    const portions = withIds.flatMap(({ id, food }) => food.portions.map((p, seq) => ({ foodId: id, label: p.label, grams: p.grams, seq })));
    for (const portionPart of chunk(portions, 5000)) await prisma.foodPortion.createMany({ data: portionPart });
    added += part.length;
    process.stdout.write(`\r  added ${added}/${fresh.length}`);
  }
  if (fresh.length > 0) process.stdout.write("\n");

  let updated = 0;
  if (update) {
    for (const food of foods) {
      const id = known.get(food.sourceId);
      if (!id) continue;
      await prisma.$transaction([
        prisma.food.update({ where: { id }, data: foodData(food) }),
        prisma.foodPortion.deleteMany({ where: { foodId: id } }),
        prisma.foodPortion.createMany({ data: food.portions.map((p, seq) => ({ foodId: id, label: p.label, grams: p.grams, seq })) }),
      ]);
      updated += 1;
    }
  }
  return { added, existing: foods.length - fresh.length, updated };
}