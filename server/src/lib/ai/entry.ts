// Shared by the AI routes: load foods and turn "food + amount" into nutrients and the body for POST /api/nutrition/logs.
import type { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../prisma.js";
import { customDto, dtoFromFood } from "../../routes/foods.js";
import type { ParsedItem } from "./parseText.js";
import { resolveAmount, type Amount } from "./amount.js";
import { findStaple } from "./staples.js";

// "158 g (1 cup)" or "100 g (2 × 1 large)" or "150 g"
const PLURAL = /^(cup|slice|can|piece|scoop|bar|bowl|glass|fillet|clove|patty|link|stick)\b/;
export function amountLabel(a: Amount): string {
  const g = `${Math.round(a.grams)} g`;
  if (!a.portionLabel || !a.servings) return g;
  const label = a.portionLabel.replace(/\s*\([^)]*\)/g, "").trim();
  if (a.servings === 1) return `${g} (${label})`;
  const rest = label.replace(/^1\s+/, "");
  const unit = label.startsWith("1 ") ? rest.replace(PLURAL, "$1s") : label;
  return label.startsWith("1 ") ? `${g} (${a.servings} ${unit})` : `${g} (${a.servings} × ${label})`;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const n = (v: Prisma.Decimal | number | null) => (v === null ? null : Number(v));

export type FoodFull = Prisma.FoodGetPayload<{ include: { portions: true } }>;
export type CustomFull = Prisma.CustomFoodGetPayload<object>;

export async function loadFoods(ids: string[]): Promise<Map<string, FoodFull>> {
  const rows = ids.length ? await prisma.food.findMany({ where: { id: { in: ids } }, include: { portions: { orderBy: { seq: "asc" } } } }) : [];
  return new Map(rows.map((r) => [r.id, r]));
}
export async function loadCustoms(userId: string, ids: string[]): Promise<Map<string, CustomFull>> {
  const rows = ids.length ? await prisma.customFood.findMany({ where: { userId, id: { in: ids } } }) : [];
  return new Map(rows.map((r) => [r.id, r]));
}

// What the confirm screen shows for one food and amount, plus the body to send to POST /api/nutrition/logs
export function buildEntry(food: FoodFull | null, custom: CustomFull | null, item: Pick<ParsedItem, "quantity" | "unit" | "phrase" | "tokens" | "states">) {
  if (food) {
    const staple = findStaple(item.tokens, item.phrase);
    const amount: Amount = resolveAmount(item.quantity, item.unit, food.portions.map((p) => ({ label: p.label, grams: Number(p.grams) })), staple, food.name);
    const f = amount.grams / 100;
    return {
      food: dtoFromFood(food),
      amount,
      nutrients: { kcal: r1(Number(food.kcal) * f), protein: r1(Number(food.protein) * f), carbs: r1(Number(food.carbs) * f), fat: r1(Number(food.fat) * f) },
      log: amount.portionLabel && amount.servings ? { foodId: food.id, portionLabel: amount.portionLabel, servings: amount.servings } : { foodId: food.id, grams: amount.grams },
    };
  }
  const c = custom as CustomFull;
  const servingGrams = n(c.servingGrams);
  const q = item.quantity ?? 1;
  let servings = q;
  if (item.unit && ["g", "kg", "oz", "lb", "ml", "l"].includes(item.unit) && servingGrams) {
    const grams = q * ({ g: 1, kg: 1000, oz: 28.35, lb: 453.6, ml: 1, l: 1000 } as Record<string, number>)[item.unit];
    servings = grams / servingGrams;
  }
  servings = Math.round(servings * 100) / 100 || 1;
  const amount: Amount = { grams: servingGrams ? Math.round(servings * servingGrams * 100) / 100 : 0, quantity: servings, unit: "serving", portionLabel: c.servingLabel, servings, basis: "portion", estimated: false, assumedQuantity: item.quantity === null, note: null };
  return {
    food: customDto(c),
    amount,
    nutrients: { kcal: r1(Number(c.kcal) * servings), protein: r1(Number(c.protein) * servings), carbs: r1(Number(c.carbs) * servings), fat: r1(Number(c.fat) * servings) },
    log: { customFoodId: c.id, servings },
  };
}