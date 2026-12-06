import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { UUID_RE } from "../lib/social.js";
import { customDto, dtoFromFood } from "./foods.js";

const router = Router();

const MEALS = ["BREAKFAST", "LUNCH", "DINNER", "SNACKS"] as const;
type Meal = (typeof MEALS)[number];
const MAX_PER_DAY = 100;
const MAX_FAVORITES = 200;
const MAX_RANGE_DAYS = 92;

const r2 = (x: number) => Math.round(x * 100) / 100;
const r1 = (x: number) => Math.round(x * 10) / 10;
const n = (value: Prisma.Decimal | number | null): number | null => (value === null ? null : Number(value));

// ---- Dates: the app sends the user's own calendar day as YYYY-MM-DD, so no time zones are involved ----

function parseDay(text: unknown): Date | null {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) return null;
  const year = date.getUTCFullYear();
  return year >= 2000 && year <= 2100 ? date : null;
}
const dayText = (date: Date) => date.toISOString().slice(0, 10);

const daySchema = z
  .string({ error: "Pick a day" })
  .transform((v, ctx) => {
    const d = parseDay(v);
    if (!d) ctx.issues.push({ code: "custom", message: "That is not a valid day", input: v });
    return d as Date;
  });

// ---- Shapes sent to the app ----

type LogRow = Prisma.FoodLogGetPayload<object>;

function entryDto(row: LogRow) {
  const servings = n(row.servings);
  const grams = n(row.grams);
  let amountLabel: string | null = null;
  if (row.portionLabel && servings !== null) amountLabel = servings === 1 ? row.portionLabel : `${servings} × ${row.portionLabel}`;
  else if (grams !== null) amountLabel = `${grams} g`;
  return {
    id: row.id,
    date: dayText(row.date),
    meal: row.meal as Meal,
    kind: row.foodId ? ("FOOD" as const) : row.customFoodId ? ("CUSTOM" as const) : ("MANUAL" as const),
    foodId: row.foodId,
    customFoodId: row.customFoodId,
    name: row.name,
    brand: row.brand,
    grams,
    servings,
    portionLabel: row.portionLabel,
    amountLabel,
    kcal: Number(row.kcal),
    protein: Number(row.protein),
    carbs: Number(row.carbs),
    fat: Number(row.fat),
    fiber: n(row.fiber),
    sugar: n(row.sugar),
    sodiumMg: n(row.sodiumMg),
    createdAt: row.createdAt.toISOString(),
  };
}
type Entry = ReturnType<typeof entryDto>;

function totalsOf(entries: Entry[]) {
  const sum = (pick: (e: Entry) => number | null) => r1(entries.reduce((acc, e) => acc + (pick(e) ?? 0), 0));
  return {
    kcal: sum((e) => e.kcal),
    protein: sum((e) => e.protein),
    carbs: sum((e) => e.carbs),
    fat: sum((e) => e.fat),
    fiber: sum((e) => e.fiber),
    sugar: sum((e) => e.sugar),
    sodiumMg: sum((e) => e.sodiumMg),
  };
}

type GoalRow = { calories: number; protein: number; carbs: number | null; fat: number | null };

// Default split used for new accounts and the app's "auto-fill": 30% protein, 25% fat, the rest carbs
export function suggestMacros(calories: number) {
  const protein = Math.round((calories * 0.3) / 4);
  const fat = Math.round((calories * 0.25) / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  return { protein, carbs, fat };
}

const DEFAULT_CALORIES = 2000;

// Everyone always has a complete goal: their own, or a 2000 kcal starting point until they set one
function goalDto(g: GoalRow | null) {
  if (!g) return { goal: { calories: DEFAULT_CALORIES, ...suggestMacros(DEFAULT_CALORIES) }, isDefault: true };
  const fat = g.fat ?? Math.round((g.calories * 0.25) / 9);
  const carbs = g.carbs ?? Math.max(0, Math.round((g.calories - g.protein * 4 - fat * 9) / 4));
  return { goal: { calories: g.calories, protein: g.protein, carbs, fat }, isDefault: false };
}

// ---- Working out what was eaten ----

const optionalNumber = (max: number) => z.number().min(0).max(max).nullable().optional();

const amountFields = {
  grams: z.number().positive("Enter an amount more than 0").max(10000, "That amount is too large").optional(),
  portionLabel: z.string().max(150).optional(),
  servings: z.number().positive("Enter an amount more than 0").max(1000, "That amount is too large").optional(),
};

const manualFields = {
  name: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Give it a name").max(120, "That name is too long"))
    .optional(),
  kcal: z.number().min(0, "Calories can't be negative").max(20000, "That is too many calories").optional(),
  protein: z.number().min(0).max(2000).optional(),
  carbs: z.number().min(0).max(4000).optional(),
  fat: z.number().min(0).max(2000).optional(),
  fiber: optionalNumber(1000),
  sugar: optionalNumber(4000),
  sodiumMg: optionalNumber(200000),
};

type Amount = { grams?: number; portionLabel?: string; servings?: number };
type Snap = {
  name: string;
  brand: string | null;
  grams: number | null;
  servings: number | null;
  portionLabel: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  sodiumMg: number | null;
};
type SnapResult = { snap: Snap; error?: undefined } | { snap?: undefined; error: string };

const scale = (value: number | null, factor: number) => (value === null ? null : r2(value * factor));

async function snapFromFood(foodId: string, amount: Amount): Promise<SnapResult> {
  const food = await prisma.food.findUnique({ where: { id: foodId }, include: { portions: true } });
  if (!food) return { error: "Food not found" };
  let grams: number;
  let servings: number | null = null;
  let portionLabel: string | null = null;
  if (amount.portionLabel) {
    const portion = food.portions.find((p) => p.label === amount.portionLabel);
    if (!portion) return { error: "That serving size does not exist for this food" };
    servings = amount.servings ?? 1;
    portionLabel = portion.label;
    grams = Number(portion.grams) * servings;
  } else if (amount.grams !== undefined) {
    grams = amount.grams;
  } else {
    return { error: "Enter an amount in grams or pick a serving size" };
  }
  const f = grams / 100;
  return {
    snap: {
      name: food.name,
      brand: food.brand,
      grams: r2(grams),
      servings,
      portionLabel,
      kcal: r2(Number(food.kcal) * f),
      protein: r2(Number(food.protein) * f),
      carbs: r2(Number(food.carbs) * f),
      fat: r2(Number(food.fat) * f),
      fiber: scale(n(food.fiber), f),
      sugar: scale(n(food.sugar), f),
      sodiumMg: scale(n(food.sodiumMg), f),
    },
  };
}

function snapFromCustom(food: Prisma.CustomFoodGetPayload<object>, amount: Amount): Snap {
  const servingGrams = n(food.servingGrams);
  let servings = amount.servings;
  if (servings === undefined && amount.grams !== undefined && servingGrams) servings = amount.grams / servingGrams;
  if (servings === undefined) servings = 1;
  servings = r2(servings);
  return {
    name: food.name,
    brand: food.brand,
    grams: servingGrams ? r2(servingGrams * servings) : null,
    servings,
    portionLabel: food.servingLabel,
    kcal: r2(Number(food.kcal) * servings),
    protein: r2(Number(food.protein) * servings),
    carbs: r2(Number(food.carbs) * servings),
    fat: r2(Number(food.fat) * servings),
    fiber: scale(n(food.fiber), servings),
    sugar: scale(n(food.sugar), servings),
    sodiumMg: scale(n(food.sodiumMg), servings),
  };
}

const logData = (snap: Snap) => ({
  name: snap.name,
  brand: snap.brand,
  grams: snap.grams,
  servings: snap.servings,
  portionLabel: snap.portionLabel,
  kcal: snap.kcal,
  protein: snap.protein,
  carbs: snap.carbs,
  fat: snap.fat,
  fiber: snap.fiber,
  sugar: snap.sugar,
  sodiumMg: snap.sodiumMg,
});

const bad = (res: { status: (code: number) => { json: (body: unknown) => void } }, message: string) => res.status(400).json({ error: message });

// ---- Goals ----

const goalSchema = z.object({
  calories: z.number({ error: "Enter your calorie goal" }).int("Use a whole number").min(500, "Calories must be at least 500").max(10000, "That calorie goal is too high"),
  protein: z.number({ error: "Enter your protein goal" }).int("Use a whole number").min(0, "Protein can't be negative").max(600, "That protein goal is too high"),
  carbs: z.number({ error: "Enter your carbs goal" }).int("Use a whole number").min(0, "Carbs can't be negative").max(1500, "That carbs goal is too high"),
  fat: z.number({ error: "Enter your fat goal" }).int("Use a whole number").min(0, "Fat can't be negative").max(600, "That fat goal is too high"),
});

router.get("/goals", async (req, res) => {
  try {
    const goal = await prisma.nutritionGoal.findUnique({ where: { userId: req.userId as string } });
    res.json(goalDto(goal));
  } catch (error) {
    console.error("GET /api/nutrition/goals failed:", error);
    res.status(500).json({ error: "Could not load your goals" });
  }
});

router.put("/goals", async (req, res) => {
  const parsed = goalSchema.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error.issues[0]?.message ?? "Invalid input");
  try {
    const me = req.userId as string;
    const data = { calories: parsed.data.calories, protein: parsed.data.protein, carbs: parsed.data.carbs, fat: parsed.data.fat };
    const goal = await prisma.nutritionGoal.upsert({ where: { userId: me }, create: { userId: me, ...data }, update: data });
    res.json(goalDto(goal));
  } catch (error) {
    console.error("PUT /api/nutrition/goals failed:", error);
    res.status(500).json({ error: "Could not save your goals" });
  }
});

// ---- One day of the diary ----

router.get("/day", async (req, res) => {
  const date = parseDay(req.query.date);
  if (!date) return bad(res, "That is not a valid day");
  try {
    const me = req.userId as string;
    const [rows, goal] = await Promise.all([
      prisma.foodLog.findMany({ where: { userId: me, date }, orderBy: { createdAt: "asc" } }),
      prisma.nutritionGoal.findUnique({ where: { userId: me } }),
    ]);
    const entries = rows.map(entryDto);
    const meals = MEALS.map((meal) => {
      const list = entries.filter((e) => e.meal === meal);
      return { meal, totals: totalsOf(list), entries: list };
    });
    const totals = totalsOf(entries);
    const { goal: shownGoal, isDefault } = goalDto(goal);
    const remaining = {
      kcal: r1(shownGoal.calories - totals.kcal),
      protein: r1(shownGoal.protein - totals.protein),
      carbs: r1(shownGoal.carbs - totals.carbs),
      fat: r1(shownGoal.fat - totals.fat),
    };
    res.json({ date: dayText(date), goal: shownGoal, isDefault, meals, totals, remaining });
  } catch (error) {
    console.error("GET /api/nutrition/day failed:", error);
    res.status(500).json({ error: "Could not load your diary" });
  }
});

// Daily totals over a range, for weekly summaries (days with nothing logged are left out)
router.get("/summary", async (req, res) => {
  const from = parseDay(req.query.from);
  const to = parseDay(req.query.to);
  if (!from || !to) return bad(res, "That is not a valid day");
  if (to < from) return bad(res, "The end day is before the start day");
  if ((to.getTime() - from.getTime()) / 86400000 + 1 > MAX_RANGE_DAYS) return bad(res, `Pick at most ${MAX_RANGE_DAYS} days`);
  try {
    const me = req.userId as string;
    const [groups, goal] = await Promise.all([
      prisma.foodLog.groupBy({
        by: ["date"],
        where: { userId: me, date: { gte: from, lte: to } },
        _sum: { kcal: true, protein: true, carbs: true, fat: true },
        _count: { _all: true },
        orderBy: { date: "asc" },
      }),
      prisma.nutritionGoal.findUnique({ where: { userId: me } }),
    ]);
    res.json({
      ...goalDto(goal),
      days: groups.map((g) => ({
        date: dayText(g.date),
        kcal: r1(Number(g._sum.kcal ?? 0)),
        protein: r1(Number(g._sum.protein ?? 0)),
        carbs: r1(Number(g._sum.carbs ?? 0)),
        fat: r1(Number(g._sum.fat ?? 0)),
        entries: g._count._all,
      })),
    });
  } catch (error) {
    console.error("GET /api/nutrition/summary failed:", error);
    res.status(500).json({ error: "Could not load the summary" });
  }
});

// ---- Logging food ----

const createSchema = z.object({
  date: daySchema,
  meal: z.enum(MEALS, { error: "Pick a meal" }),
  foodId: z.string().optional(),
  customFoodId: z.string().optional(),
  ...amountFields,
  ...manualFields,
});

router.post("/logs", async (req, res) => {
  const parsed = createSchema.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error.issues[0]?.message ?? "Invalid input");
  const input = parsed.data;
  try {
    const me = req.userId as string;
    if (input.foodId && input.customFoodId) return bad(res, "Pick one food");
    if ((await prisma.foodLog.count({ where: { userId: me, date: input.date } })) >= MAX_PER_DAY) {
      return bad(res, `You can log up to ${MAX_PER_DAY} items a day`);
    }

    let snap: Snap;
    let foodId: string | null = null;
    let customFoodId: string | null = null;
    if (input.foodId) {
      if (!UUID_RE.test(input.foodId)) return bad(res, "Food not found");
      const result = await snapFromFood(input.foodId, input);
      if (!result.snap) return bad(res, result.error);
      snap = result.snap;
      foodId = input.foodId;
    } else if (input.customFoodId) {
      const custom = UUID_RE.test(input.customFoodId) ? await prisma.customFood.findFirst({ where: { id: input.customFoodId, userId: me } }) : null;
      if (!custom) return bad(res, "Food not found");
      snap = snapFromCustom(custom, input);
      customFoodId = custom.id;
    } else {
      if (!input.name) return bad(res, "Give it a name");
      if (input.kcal === undefined) return bad(res, "Enter the calories");
      snap = {
        name: input.name,
        brand: null,
        grams: null,
        servings: null,
        portionLabel: null,
        kcal: r2(input.kcal),
        protein: r2(input.protein ?? 0),
        carbs: r2(input.carbs ?? 0),
        fat: r2(input.fat ?? 0),
        fiber: input.fiber ?? null,
        sugar: input.sugar ?? null,
        sodiumMg: input.sodiumMg ?? null,
      };
    }
    const row = await prisma.foodLog.create({ data: { userId: me, date: input.date, meal: input.meal, foodId, customFoodId, ...logData(snap) } });
    res.status(201).json(entryDto(row));
  } catch (error) {
    console.error("POST /api/nutrition/logs failed:", error);
    res.status(500).json({ error: "Could not log that food" });
  }
});

const updateSchema = z.object({
  date: daySchema.optional(),
  meal: z.enum(MEALS, { error: "Pick a meal" }).optional(),
  ...amountFields,
  ...manualFields,
});

router.put("/logs/:id", async (req, res) => {
  const parsed = updateSchema.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error.issues[0]?.message ?? "Invalid input");
  const input = parsed.data;
  try {
    const me = req.userId as string;
    const id = String(req.params.id);
    const log = UUID_RE.test(id) ? await prisma.foodLog.findFirst({ where: { id, userId: me } }) : null;
    if (!log) {
      res.status(404).json({ error: "Entry not found" });
      return;
    }
    if (input.date && dayText(input.date) !== dayText(log.date)) {
      if ((await prisma.foodLog.count({ where: { userId: me, date: input.date } })) >= MAX_PER_DAY) {
        return bad(res, `You can log up to ${MAX_PER_DAY} items a day`);
      }
    }

    const data: Prisma.FoodLogUncheckedUpdateInput = {};
    if (input.date) data.date = input.date;
    if (input.meal) data.meal = input.meal;

    const changesAmount = input.grams !== undefined || input.portionLabel !== undefined || input.servings !== undefined;
    // Changing only the number of servings keeps the serving size the entry already had
    const amount: Amount = { grams: input.grams, portionLabel: input.portionLabel, servings: input.servings };
    if (amount.servings !== undefined && amount.portionLabel === undefined && amount.grams === undefined && log.portionLabel && log.foodId) amount.portionLabel = log.portionLabel;
    if (log.foodId) {
      if (changesAmount) {
        const result = await snapFromFood(log.foodId, amount);
        if (!result.snap) return bad(res, result.error);
        Object.assign(data, logData(result.snap));
      }
    } else if (log.customFoodId) {
      if (changesAmount) {
        const custom = await prisma.customFood.findFirst({ where: { id: log.customFoodId, userId: me } });
        if (!custom) return bad(res, "Food not found");
        Object.assign(data, logData(snapFromCustom(custom, input)));
      }
    } else {
      // A typed-in entry (or one whose food was deleted): its nutrients can be edited directly
      let factor = 1;
      if (changesAmount) {
        const oldServings = n(log.servings);
        const oldGrams = n(log.grams);
        if (oldServings !== null && input.servings !== undefined) factor = input.servings / oldServings;
        else if (oldGrams !== null && input.grams !== undefined) factor = input.grams / oldGrams;
        else return bad(res, "This entry has a fixed amount. Edit its calories instead.");
        data.grams = oldGrams === null ? null : r2(oldGrams * factor);
        data.servings = oldServings === null ? null : r2(oldServings * factor);
      }
      if (input.name !== undefined) data.name = input.name;
      const pick = (typed: number | null | undefined, old: Prisma.Decimal | null) => (typed !== undefined ? typed : old === null ? null : r2(Number(old) * factor));
      data.kcal = r2(input.kcal ?? Number(log.kcal) * factor);
      data.protein = r2(input.protein ?? Number(log.protein) * factor);
      data.carbs = r2(input.carbs ?? Number(log.carbs) * factor);
      data.fat = r2(input.fat ?? Number(log.fat) * factor);
      data.fiber = pick(input.fiber, log.fiber);
      data.sugar = pick(input.sugar, log.sugar);
      data.sodiumMg = pick(input.sodiumMg, log.sodiumMg);
    }

    const row = await prisma.foodLog.update({ where: { id }, data });
    res.json(entryDto(row));
  } catch (error) {
    console.error("PUT /api/nutrition/logs/:id failed:", error);
    res.status(500).json({ error: "Could not update the entry" });
  }
});

router.delete("/logs/:id", async (req, res) => {
  try {
    const id = String(req.params.id);
    const result = UUID_RE.test(id) ? await prisma.foodLog.deleteMany({ where: { id, userId: req.userId as string } }) : { count: 0 };
    if (result.count === 0) {
      res.status(404).json({ error: "Entry not found" });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/nutrition/logs/:id failed:", error);
    res.status(500).json({ error: "Could not delete the entry" });
  }
});

// Copy a day (or one meal) onto another day / meal, e.g. "same breakfast as yesterday"
const copySchema = z.object({
  fromDate: daySchema,
  toDate: daySchema,
  fromMeal: z.enum(MEALS).optional(),
  toMeal: z.enum(MEALS).optional(),
});

router.post("/copy", async (req, res) => {
  const parsed = copySchema.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, parsed.error.issues[0]?.message ?? "Invalid input");
  const { fromDate, toDate, fromMeal } = parsed.data;
  const toMeal = parsed.data.toMeal ?? fromMeal;
  if (parsed.data.toMeal && !fromMeal) return bad(res, "Pick which meal to copy");
  if (dayText(fromDate) === dayText(toDate) && (toMeal ?? null) === (fromMeal ?? null)) return bad(res, "Pick a different day or meal to copy to");
  try {
    const me = req.userId as string;
    const source = await prisma.foodLog.findMany({ where: { userId: me, date: fromDate, ...(fromMeal ? { meal: fromMeal } : {}) }, orderBy: { createdAt: "asc" } });
    if (source.length === 0) return bad(res, "There is nothing to copy");
    if ((await prisma.foodLog.count({ where: { userId: me, date: toDate } })) + source.length > MAX_PER_DAY) {
      return bad(res, `You can log up to ${MAX_PER_DAY} items a day`);
    }
    await prisma.foodLog.createMany({
      data: source.map((row) => ({
        userId: me,
        date: toDate,
        meal: toMeal ?? row.meal,
        foodId: row.foodId,
        customFoodId: row.customFoodId,
        name: row.name,
        brand: row.brand,
        grams: row.grams,
        servings: row.servings,
        portionLabel: row.portionLabel,
        kcal: row.kcal,
        protein: row.protein,
        carbs: row.carbs,
        fat: row.fat,
        fiber: row.fiber,
        sugar: row.sugar,
        sodiumMg: row.sodiumMg,
      })),
    });
    res.status(201).json({ copied: source.length });
  } catch (error) {
    console.error("POST /api/nutrition/copy failed:", error);
    res.status(500).json({ error: "Could not copy those entries" });
  }
});

// ---- Recents and favourites ----

async function loadFoodDtos(foodIds: string[], customIds: string[], me: string) {
  const [foods, customs] = await Promise.all([
    foodIds.length ? prisma.food.findMany({ where: { id: { in: foodIds } }, include: { portions: true } }) : [],
    customIds.length ? prisma.customFood.findMany({ where: { id: { in: customIds }, userId: me } }) : [],
  ]);
  return { foods: new Map(foods.map((f) => [f.id, dtoFromFood(f)])), customs: new Map(customs.map((c) => [c.id, customDto(c)])) };
}

// The last foods you logged, newest first, with the amount you used last time
router.get("/recents", async (req, res) => {
  try {
    const me = req.userId as string;
    const rows = await prisma.foodLog.findMany({
      where: { userId: me, OR: [{ foodId: { not: null } }, { customFoodId: { not: null } }] },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { foodId: true, customFoodId: true, grams: true, servings: true, portionLabel: true },
    });
    const seen = new Set<string>();
    const picked: typeof rows = [];
    for (const row of rows) {
      const key = (row.foodId ?? row.customFoodId) as string;
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(row);
      if (picked.length === 20) break;
    }
    const { foods, customs } = await loadFoodDtos(
      picked.flatMap((p) => (p.foodId ? [p.foodId] : [])),
      picked.flatMap((p) => (p.customFoodId ? [p.customFoodId] : [])),
      me,
    );
    const items = picked.flatMap((p) => {
      const food = p.foodId ? foods.get(p.foodId) : p.customFoodId ? customs.get(p.customFoodId) : undefined;
      return food ? [{ food, last: { grams: n(p.grams), servings: n(p.servings), portionLabel: p.portionLabel } }] : [];
    });
    res.json({ items });
  } catch (error) {
    console.error("GET /api/nutrition/recents failed:", error);
    res.status(500).json({ error: "Could not load your recent foods" });
  }
});

router.get("/favorites", async (req, res) => {
  try {
    const me = req.userId as string;
    const rows = await prisma.favoriteFood.findMany({ where: { userId: me }, orderBy: { createdAt: "desc" }, take: MAX_FAVORITES });
    const { foods, customs } = await loadFoodDtos(
      rows.flatMap((r) => (r.foodId ? [r.foodId] : [])),
      rows.flatMap((r) => (r.customFoodId ? [r.customFoodId] : [])),
      me,
    );
    const items = rows.flatMap((r) => {
      const food = r.foodId ? foods.get(r.foodId) : r.customFoodId ? customs.get(r.customFoodId) : undefined;
      return food ? [food] : [];
    });
    res.json({ items });
  } catch (error) {
    console.error("GET /api/nutrition/favorites failed:", error);
    res.status(500).json({ error: "Could not load your favourites" });
  }
});

const favoriteSchema = z.object({ foodId: z.string().optional(), customFoodId: z.string().optional() });

router.post("/favorites", async (req, res) => {
  const parsed = favoriteSchema.safeParse(req.body ?? {});
  if (!parsed.success) return bad(res, "Invalid input");
  const { foodId, customFoodId } = parsed.data;
  if (!!foodId === !!customFoodId) return bad(res, "Pick one food");
  try {
    const me = req.userId as string;
    if (foodId) {
      if (!UUID_RE.test(foodId) || !(await prisma.food.findUnique({ where: { id: foodId }, select: { id: true } }))) return bad(res, "Food not found");
    } else if (!customFoodId || !UUID_RE.test(customFoodId) || !(await prisma.customFood.findFirst({ where: { id: customFoodId, userId: me }, select: { id: true } }))) {
      return bad(res, "Food not found");
    }
    const exists = await prisma.favoriteFood.findFirst({ where: { userId: me, ...(foodId ? { foodId } : { customFoodId }) }, select: { id: true } });
    if (!exists) {
      if ((await prisma.favoriteFood.count({ where: { userId: me } })) >= MAX_FAVORITES) return bad(res, `You can save up to ${MAX_FAVORITES} favourites`);
      await prisma.favoriteFood.create({ data: { userId: me, foodId: foodId ?? null, customFoodId: customFoodId ?? null } });
    }
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error("POST /api/nutrition/favorites failed:", error);
    res.status(500).json({ error: "Could not save the favourite" });
  }
});

// :id is the food's id (or your own food's id)
router.delete("/favorites/:id", async (req, res) => {
  try {
    const id = String(req.params.id);
    if (UUID_RE.test(id)) {
      await prisma.favoriteFood.deleteMany({ where: { userId: req.userId as string, OR: [{ foodId: id }, { customFoodId: id }] } });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/nutrition/favorites/:id failed:", error);
    res.status(500).json({ error: "Could not remove the favourite" });
  }
});

export default router;