import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { UUID_RE } from "../lib/social.js";
import { barcodeCandidates, fetchFromOpenFoodFacts, LookupError } from "../lib/offLookup.js";

const router = Router();

const MAX_CUSTOM = 300;

const n = (value: Prisma.Decimal | number | null): number | null => (value === null ? null : Number(value));

// ---- Shapes sent to the app ----

type FoodRow = {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  source: string;
  is_generic: boolean;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  sat_fat: number | null;
  sodium_mg: number | null;
  portion_label?: string | null;
  portion_grams?: number | null;
};

function foodDto(row: FoodRow) {
  return {
    kind: "FOOD" as const,
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    source: row.source,
    isGeneric: row.is_generic,
    per100g: { kcal: row.kcal, protein: row.protein, carbs: row.carbs, fat: row.fat, fiber: row.fiber, sugar: row.sugar, satFat: row.sat_fat, sodiumMg: row.sodium_mg },
    defaultPortion: row.portion_label ? { label: row.portion_label, grams: row.portion_grams as number } : null,
  };
}

type CustomRow = Prisma.CustomFoodGetPayload<object>;

function customDto(row: CustomRow) {
  return {
    kind: "CUSTOM" as const,
    id: row.id,
    name: row.name,
    brand: row.brand,
    servingLabel: row.servingLabel,
    servingGrams: n(row.servingGrams),
    perServing: { kcal: Number(row.kcal), protein: Number(row.protein), carbs: Number(row.carbs), fat: Number(row.fat), fiber: n(row.fiber), sugar: n(row.sugar), sodiumMg: n(row.sodiumMg) },
  };
}

// ---- Search ----

const likeEscape = (text: string) => text.replace(/[\\%_]/g, (m) => `\\${m}`);
const regexEscape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const searchSchema = z.object({
  q: z
    .string({ error: "Type what you are looking for" })
    .transform((v) => v.trim().toLowerCase())
    .pipe(z.string().min(2, "Type at least 2 letters").max(60, "That search is too long")),
  limit: z.coerce.number().int().min(1).default(25).transform((n) => Math.min(n, 50)),
  offset: z.coerce.number().int().min(0).max(500).default(0),
});

// GET /api/foods/search?q=chicken breast  -> { custom: [your own foods], foods: [database foods], hasMore }
router.get("/search", async (req, res) => {
  const parsed = searchSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const { q, limit, offset } = parsed.data;
  const tokens = q.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 6);
  if (tokens.length === 0) {
    res.status(400).json({ error: "Type at least 2 letters" });
    return;
  }

  try {
    const matchAll = Prisma.join(tokens.map((t) => Prisma.sql`(f.name ILIKE ${`%${likeEscape(t)}%`} OR f.brand ILIKE ${`%${likeEscape(t)}%`})`), " AND ");
    const wordStarts = Prisma.join(tokens.map((t) => Prisma.sql`f.name ~* ${`(^|[^a-z0-9])${regexEscape(t)}`}`), " AND ");
    const phrase = tokens.join(" ");

    // Basic foods first, then the closest name, then short names (plain "Egg" before "Egg salad sandwich")
    const rows = await prisma.$queryRaw<FoodRow[]>`
      SELECT f.id, f.name, f.brand, f.category, f.source::text AS source, f.is_generic,
             f.kcal::float8 AS kcal, f.protein::float8 AS protein, f.carbs::float8 AS carbs, f.fat::float8 AS fat,
             f.fiber::float8 AS fiber, f.sugar::float8 AS sugar, f.sat_fat::float8 AS sat_fat, f.sodium_mg::float8 AS sodium_mg,
             (SELECT p.label FROM food_portions p WHERE p.food_id = f.id ORDER BY p.seq LIMIT 1) AS portion_label,
             (SELECT p.grams::float8 FROM food_portions p WHERE p.food_id = f.id ORDER BY p.seq LIMIT 1) AS portion_grams
      FROM foods f
      WHERE ${matchAll}
      ORDER BY (NOT f.is_generic),
               CASE WHEN lower(f.name) = ${phrase} THEN 0
                    WHEN lower(f.name) LIKE ${`${likeEscape(phrase)}%`} THEN 1
                    WHEN ${wordStarts} THEN 2
                    ELSE 3 END,
               length(f.name), f.popularity DESC, f.name
      LIMIT ${limit + 1} OFFSET ${offset}`;

    const custom =
      offset === 0
        ? await prisma.customFood.findMany({
            where: {
              userId: req.userId as string,
              AND: tokens.map((t) => ({ OR: [{ name: { contains: t, mode: "insensitive" as const } }, { brand: { contains: t, mode: "insensitive" as const } }] })),
            },
            orderBy: { name: "asc" },
            take: 10,
          })
        : [];

    res.json({ custom: custom.map(customDto), foods: rows.slice(0, limit).map(foodDto), hasMore: rows.length > limit });
  } catch (error) {
    console.error("GET /api/foods/search failed:", error);
    res.status(500).json({ error: "Could not search foods" });
  }
});

// ---- Your own foods (private quick-add) ----

const optionalNumber = (max: number) => z.number().min(0).max(max).nullable().optional();

const customSchema = z.object({
  name: z
    .string({ error: "Give it a name" })
    .transform((v) => v.trim())
    .pipe(z.string().min(1, "Give it a name").max(120, "That name is too long")),
  brand: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().max(80, "That brand is too long"))
    .nullable()
    .optional(),
  servingLabel: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1).max(60, "That serving name is too long"))
    .optional(),
  servingGrams: z.number().positive("Grams must be more than 0").max(5000).nullable().optional(),
  kcal: z.number({ error: "Enter the calories" }).min(0, "Calories can't be negative").max(5000, "That is too many calories for one serving"),
  protein: z.number().min(0).max(500).optional(),
  carbs: z.number().min(0).max(1000).optional(),
  fat: z.number().min(0).max(500).optional(),
  fiber: optionalNumber(500),
  sugar: optionalNumber(1000),
  sodiumMg: optionalNumber(50000),
});

const customData = (input: z.infer<typeof customSchema>) => ({
  name: input.name,
  brand: input.brand ? input.brand : null,
  servingLabel: input.servingLabel ?? "1 serving",
  servingGrams: input.servingGrams ?? null,
  kcal: input.kcal,
  protein: input.protein ?? 0,
  carbs: input.carbs ?? 0,
  fat: input.fat ?? 0,
  fiber: input.fiber ?? null,
  sugar: input.sugar ?? null,
  sodiumMg: input.sodiumMg ?? null,
});

router.get("/custom", async (req, res) => {
  try {
    const rows = await prisma.customFood.findMany({ where: { userId: req.userId as string }, orderBy: { name: "asc" }, take: MAX_CUSTOM });
    res.json({ items: rows.map(customDto) });
  } catch (error) {
    console.error("GET /api/foods/custom failed:", error);
    res.status(500).json({ error: "Could not load your foods" });
  }
});

router.post("/custom", async (req, res) => {
  const parsed = customSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const me = req.userId as string;
    if ((await prisma.customFood.count({ where: { userId: me } })) >= MAX_CUSTOM) {
      res.status(400).json({ error: `You can save up to ${MAX_CUSTOM} of your own foods` });
      return;
    }
    const row = await prisma.customFood.create({ data: { userId: me, ...customData(parsed.data) } });
    res.status(201).json(customDto(row));
  } catch (error) {
    console.error("POST /api/foods/custom failed:", error);
    res.status(500).json({ error: "Could not save the food" });
  }
});

router.put("/custom/:id", async (req, res) => {
  const parsed = customSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const id = String(req.params.id);
    const owned = UUID_RE.test(id) ? await prisma.customFood.findFirst({ where: { id, userId: req.userId as string }, select: { id: true } }) : null;
    if (!owned) {
      res.status(404).json({ error: "Food not found" });
      return;
    }
    const row = await prisma.customFood.update({ where: { id }, data: customData(parsed.data) });
    res.json(customDto(row));
  } catch (error) {
    console.error("PUT /api/foods/custom/:id failed:", error);
    res.status(500).json({ error: "Could not save the food" });
  }
});

router.delete("/custom/:id", async (req, res) => {
  try {
    const id = String(req.params.id);
    const result = UUID_RE.test(id) ? await prisma.customFood.deleteMany({ where: { id, userId: req.userId as string } }) : { count: 0 };
    if (result.count === 0) {
      res.status(404).json({ error: "Food not found" });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/foods/custom/:id failed:", error);
    res.status(500).json({ error: "Could not delete the food" });
  }
});

async function loadDetail(id: string) {
  const food = await prisma.food.findUnique({ where: { id }, include: { portions: { orderBy: { seq: "asc" } } } });
  if (!food) return null;
  return {
    ...foodDto({
      id: food.id,
      name: food.name,
      brand: food.brand,
      category: food.category,
      source: food.source,
      is_generic: food.isGeneric,
      kcal: Number(food.kcal),
      protein: Number(food.protein),
      carbs: Number(food.carbs),
      fat: Number(food.fat),
      fiber: n(food.fiber),
      sugar: n(food.sugar),
      sat_fat: n(food.satFat),
      sodium_mg: n(food.sodiumMg),
      portion_label: food.portions[0]?.label ?? null,
      portion_grams: food.portions[0] ? Number(food.portions[0].grams) : null,
    }),
    portions: food.portions.map((p) => ({ label: p.label, grams: Number(p.grams) })),
  };
}

// GET /api/foods/barcode/:code -> the product with that barcode: ours first, else asked from Open Food Facts once
router.get("/barcode/:code", async (req, res) => {
  const code = String(req.params.code).trim();
  if (!/^\d{6,14}$/.test(code)) {
    res.status(400).json({ error: "That does not look like a food barcode" });
    return;
  }
  try {
    const candidates = barcodeCandidates(code);
    const local = await prisma.food.findFirst({ where: { source: "OPEN_FOOD_FACTS", sourceId: { in: candidates } }, select: { id: true } });
    const id = local?.id ?? (await fetchFromOpenFoodFacts(code));
    const detail = await loadDetail(id);
    if (!detail) {
      res.status(404).json({ error: "Product not found" });
      return;
    }
    res.json(detail);
  } catch (error) {
    if (error instanceof LookupError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error("GET /api/foods/barcode/:code failed:", error);
    res.status(500).json({ error: "Could not look up that barcode" });
  }
});

// GET /api/foods/:id -> a database food with all its portions
router.get("/:id", async (req, res) => {
  try {
    const id = String(req.params.id);
    const detail = UUID_RE.test(id) ? await loadDetail(id) : null;
    if (!detail) {
      res.status(404).json({ error: "Food not found" });
      return;
    }
    res.json(detail);
  } catch (error) {
    console.error("GET /api/foods/:id failed:", error);
    res.status(500).json({ error: "Could not load the food" });
  }
});

// Used by the nutrition diary (recents and favourites)
export function dtoFromFood(food: Prisma.FoodGetPayload<{ include: { portions: true } }>) {
  const first = food.portions.slice().sort((a, b) => a.seq - b.seq)[0];
  return foodDto({
    id: food.id,
    name: food.name,
    brand: food.brand,
    category: food.category,
    source: food.source,
    is_generic: food.isGeneric,
    kcal: Number(food.kcal),
    protein: Number(food.protein),
    carbs: Number(food.carbs),
    fat: Number(food.fat),
    fiber: n(food.fiber),
    sugar: n(food.sugar),
    sat_fat: n(food.satFat),
    sodium_mg: n(food.sodiumMg),
    portion_label: first?.label ?? null,
    portion_grams: first ? Number(first.grams) : null,
  });
}
export { customDto };

export default router;