// Reads the person's own diary and goals. Every number the question answers show comes from here or from the food database.
import { prisma } from "../prisma.js";
import { suggestMacros } from "../../routes/nutrition.js";

export type Meal = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACKS";
export const MEALS: Meal[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACKS"];
export type Nutrient = "kcal" | "protein" | "carbs" | "fat" | "fiber" | "sugar" | "sodiumMg";
export type Macros = { kcal: number; protein: number; carbs: number; fat: number };
export type Goal = Macros & { isDefault: boolean };

const r1 = (x: number) => Math.round(x * 10) / 10;

export const dayText = (d: Date) => d.toISOString().slice(0, 10);
export const parseDay = (text: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || dayText(d) !== text ? null : d;
};
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400000);

export async function goalFor(userId: string): Promise<Goal> {
  const g = await prisma.nutritionGoal.findUnique({ where: { userId } });
  if (!g) return { kcal: 2000, ...suggestMacros(2000), isDefault: true };
  const fat = g.fat ?? Math.round((g.calories * 0.25) / 9);
  const carbs = g.carbs ?? Math.max(0, Math.round((g.calories - g.protein * 4 - fat * 9) / 4));
  return { kcal: g.calories, protein: g.protein, carbs, fat, isDefault: false };
}

export type DayEntry = { id: string; meal: Meal; name: string; grams: number | null; kcal: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number; sodiumMg: number; foodId: string | null };

export async function entriesFor(userId: string, from: Date, to: Date, meal: Meal | null): Promise<DayEntry[]> {
  const rows = await prisma.foodLog.findMany({
    where: { userId, date: { gte: from, lte: to }, ...(meal ? { meal } : {}) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    meal: r.meal,
    name: r.name,
    grams: r.grams === null ? null : Number(r.grams),
    kcal: Number(r.kcal),
    protein: Number(r.protein),
    carbs: Number(r.carbs),
    fat: Number(r.fat),
    fiber: Number(r.fiber ?? 0),
    sugar: Number(r.sugar ?? 0),
    sodiumMg: Number(r.sodiumMg ?? 0),
    foodId: r.foodId,
  }));
}

export type Totals = Macros & { fiber: number; sugar: number; sodiumMg: number };
export const sumEntries = (list: DayEntry[]): Totals => ({
  kcal: r1(list.reduce((a, e) => a + e.kcal, 0)),
  protein: r1(list.reduce((a, e) => a + e.protein, 0)),
  carbs: r1(list.reduce((a, e) => a + e.carbs, 0)),
  fat: r1(list.reduce((a, e) => a + e.fat, 0)),
  fiber: r1(list.reduce((a, e) => a + e.fiber, 0)),
  sugar: r1(list.reduce((a, e) => a + e.sugar, 0)),
  sodiumMg: r1(list.reduce((a, e) => a + e.sodiumMg, 0)),
});

// How many days in a range have anything logged
export async function loggedDays(userId: string, from: Date, to: Date, meal: Meal | null): Promise<number> {
  const groups = await prisma.foodLog.groupBy({ by: ["date"], where: { userId, date: { gte: from, lte: to }, ...(meal ? { meal } : {}) } });
  return groups.length;
}

// Foods this person logs most, with the amount they usually have (for "your usual" suggestions)
export async function usualFoods(userId: string, today: Date, meal: Meal, days = 45, limit = 12) {
  const groups = await prisma.foodLog.groupBy({
    by: ["foodId"],
    where: { userId, meal, foodId: { not: null }, date: { gte: addDays(today, -days), lte: today } },
    _count: { _all: true },
    _avg: { grams: true },
    orderBy: { _count: { foodId: "desc" } },
    take: limit,
  });
  return groups.flatMap((g) => (g.foodId && g._avg.grams !== null ? [{ foodId: g.foodId, times: g._count._all, grams: Number(g._avg.grams) }] : []));
}