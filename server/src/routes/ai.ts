import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { UUID_RE } from "../lib/social.js";
import { customDto, dtoFromFood } from "./foods.js";
import { phraseKey, type ParsedItem, type Unit } from "../lib/ai/parseText.js";
import { parseSmart, parserMode } from "../lib/ai/hybrid.js";
import { llmStatus } from "../lib/ai/llm.js";
import { resolveAmount, type Amount } from "../lib/ai/amount.js";
import { resolveFood, type Reason, type Resolution } from "../lib/ai/ground.js";
import { findStaple } from "../lib/ai/staples.js";

const router = Router();
const MAX_ITEMS = 15;
const r1 = (x: number) => Math.round(x * 10) / 10;
const n = (v: Prisma.Decimal | number | null) => (v === null ? null : Number(v));

type FoodFull = Prisma.FoodGetPayload<{ include: { portions: true } }>;
type CustomFull = Prisma.CustomFoodGetPayload<object>;

async function loadFoods(ids: string[]): Promise<Map<string, FoodFull>> {
  const rows = ids.length ? await prisma.food.findMany({ where: { id: { in: ids } }, include: { portions: { orderBy: { seq: "asc" } } } }) : [];
  return new Map(rows.map((r) => [r.id, r]));
}
async function loadCustoms(userId: string, ids: string[]): Promise<Map<string, CustomFull>> {
  const rows = ids.length ? await prisma.customFood.findMany({ where: { userId, id: { in: ids } } }) : [];
  return new Map(rows.map((r) => [r.id, r]));
}

// What the confirm screen shows for one food and amount, plus the body to send to POST /api/nutrition/logs
function buildEntry(food: FoodFull | null, custom: CustomFull | null, item: Pick<ParsedItem, "quantity" | "unit" | "phrase" | "tokens" | "states">) {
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

// GET /api/ai/status -> how sentences are read and whether the language model is ready
router.get("/status", async (_req, res) => {
  const mode = parserMode();
  const model = mode === "rules" ? null : await llmStatus();
  res.json({ parser: mode, model });
});

const textSchema = z.object({ text: z.string({ error: "Type what you ate" }).transform((v) => v.trim()).pipe(z.string().min(2, "Type what you ate").max(500, "That is too long, try fewer foods at once")) });

// POST /api/ai/parse { text } -> { meal, items: [{ raw, phrase, quantity, unit, key, reason, food, amount, nutrients, log, alternatives }] }
router.post("/parse", async (req, res) => {
  const parsed = textSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const me = req.userId as string;
    const smart = await parseSmart(parsed.data.text);
    const result = smart.parsed;
    if (result.items.length === 0) {
      res.json({ meal: result.meal, items: [], parser: smart.via });
      return;
    }
    const items = result.items.slice(0, MAX_ITEMS);
    const resolutions: Resolution[] = [];
    for (const item of items) resolutions.push(await resolveFood(me, item));

    const foodIds = resolutions.flatMap((r) => [r.chosen, ...r.alternatives]).filter((x) => x?.kind === "FOOD").map((x) => (x as { id: string }).id);
    const customIds = resolutions.flatMap((r) => [r.chosen, ...r.alternatives]).filter((x) => x?.kind === "CUSTOM").map((x) => (x as { id: string }).id);
    const [foods, customs] = await Promise.all([loadFoods(Array.from(new Set(foodIds))), loadCustoms(me, Array.from(new Set(customIds)))]);

    const out = items.map((item, i) => {
      const r = resolutions[i];
      const base = { raw: item.raw, phrase: item.phrase, states: item.states, quantity: item.quantity, unit: item.unit, key: phraseKey(item) };
      const pick = r.chosen?.kind === "FOOD" ? foods.get(r.chosen.id) ?? null : null;
      const pickCustom = r.chosen?.kind === "CUSTOM" ? customs.get(r.chosen.id) ?? null : null;
      const alternatives: object[] = [];
      for (const a of r.alternatives) {
        const f = a.kind === "FOOD" ? foods.get(a.id) : undefined;
        const c = a.kind === "CUSTOM" ? customs.get(a.id) : undefined;
        if (f) alternatives.push(dtoFromFood(f));
        else if (c) alternatives.push(customDto(c));
      }
      if (!pick && !pickCustom) return { ...base, reason: null as Reason | null, matched: false, needsCheck: true, food: null, amount: null, nutrients: null, log: null, alternatives };
      const entry = buildEntry(pick, pickCustom, item);
      return { ...base, reason: r.reason, matched: true, needsCheck: r.relaxed || entry.amount.estimated, ...entry, alternatives };
    });
    res.json({ meal: result.meal, items: out, truncated: result.items.length > MAX_ITEMS, parser: smart.via, parseMs: smart.ms });
  } catch (error) {
    console.error("POST /api/ai/parse failed:", error);
    res.status(500).json({ error: "Could not read that. Try the search instead." });
  }
});

const UNITS = ["g", "kg", "oz", "lb", "ml", "l", "fl_oz", "cup", "tbsp", "tsp", "slice", "glass", "bowl", "plate", "handful", "can", "bottle", "serving", "scoop", "bar", "clove", "piece", "count"] as const;
const resolveSchema = z.object({
  foodId: z.string().optional(),
  customFoodId: z.string().optional(),
  quantity: z.number().positive().max(10000).nullable().optional(),
  unit: z.enum(UNITS).nullable().optional(),
  phrase: z.string().max(120).optional(),
});

// POST /api/ai/resolve { foodId | customFoodId, quantity, unit, phrase? } -> the same item for a food the person picked with "Change"
router.post("/resolve", async (req, res) => {
  const parsed = resolveSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const input = parsed.data;
  try {
    const me = req.userId as string;
    if (!!input.foodId === !!input.customFoodId) {
      res.status(400).json({ error: "Pick one food" });
      return;
    }
    const phrase = (input.phrase ?? "").toLowerCase();
    const item = { quantity: input.quantity ?? null, unit: (input.unit ?? null) as Unit | null, phrase, tokens: phrase.split(/\s+/).filter(Boolean), states: [] as string[] };
    if (input.foodId) {
      const food = UUID_RE.test(input.foodId) ? (await loadFoods([input.foodId])).get(input.foodId) : undefined;
      if (!food) {
        res.status(404).json({ error: "Food not found" });
        return;
      }
      res.json(buildEntry(food, null, item));
      return;
    }
    const custom = UUID_RE.test(input.customFoodId as string) ? (await loadCustoms(me, [input.customFoodId as string])).get(input.customFoodId as string) : undefined;
    if (!custom) {
      res.status(404).json({ error: "Food not found" });
      return;
    }
    res.json(buildEntry(null, custom, item));
  } catch (error) {
    console.error("POST /api/ai/resolve failed:", error);
    res.status(500).json({ error: "Could not load that food" });
  }
});

const choicesSchema = z.object({
  choices: z
    .array(z.object({ key: z.string().min(1).max(120), foodId: z.string().optional(), customFoodId: z.string().optional() }))
    .min(1)
    .max(30),
});

// POST /api/ai/choices { choices: [{ key, foodId | customFoodId }] } -> remembers what each phrase meant for this person
router.post("/choices", async (req, res) => {
  const parsed = choicesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const me = req.userId as string;
    let saved = 0;
    for (const c of parsed.data.choices) {
      if (!!c.foodId === !!c.customFoodId) continue;
      if (c.foodId) {
        if (!UUID_RE.test(c.foodId) || !(await prisma.food.findUnique({ where: { id: c.foodId }, select: { id: true } }))) continue;
      } else if (!UUID_RE.test(c.customFoodId as string) || !(await prisma.customFood.findFirst({ where: { id: c.customFoodId, userId: me }, select: { id: true } }))) continue;
      const data = { foodId: c.foodId ?? null, customFoodId: c.customFoodId ?? null };
      await prisma.aiFoodChoice.upsert({
        where: { userId_phraseKey: { userId: me, phraseKey: c.key } },
        create: { userId: me, phraseKey: c.key, ...data },
        update: { ...data, uses: { increment: 1 } },
      });
      saved++;
    }
    res.json({ saved });
  } catch (error) {
    console.error("POST /api/ai/choices failed:", error);
    res.status(500).json({ error: "Could not save your choices" });
  }
});

export default router;