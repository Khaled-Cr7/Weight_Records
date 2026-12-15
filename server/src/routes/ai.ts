import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { UUID_RE } from "../lib/social.js";
import { customDto, dtoFromFood } from "./foods.js";
import { phraseKey, type ParsedItem, type Unit } from "../lib/ai/parseText.js";
import { markModelDown, modelUsable, parseSmart, parserMode } from "../lib/ai/hybrid.js";
import { resolveChecked, type Fit } from "../lib/ai/pick.js";
import { llmStatus, logLlm } from "../lib/ai/llm.js";
import { resolveFood, type Reason, type Resolution } from "../lib/ai/ground.js";
import { buildEntry, loadCustoms, loadFoods } from "../lib/ai/entry.js";
import { answerQuestion } from "../lib/ai/answer.js";

const router = Router();
const MAX_ITEMS = 15;

// GET /api/ai/status -> how sentences are read and whether the language model is ready
router.get("/status", async (_req, res) => {
  const mode = parserMode();
  const model = mode === "rules" ? null : await llmStatus();
  const logModel = mode === "rules" ? null : await llmStatus(logLlm());
  res.json({ parser: mode, model, logModel });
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
    const text = parsed.data.text;
    // With the model on, it reads every sentence (it keeps brands and dish names) and then checks every match
    const useModel = parserMode() !== "rules" && modelUsable();
    const smart = await parseSmart(text, useModel ? { mode: "model", llm: logLlm() } : {});
    const result = smart.parsed;
    if (result.items.length === 0) {
      res.json({ meal: result.meal, items: [], parser: smart.via });
      return;
    }
    const items = result.items.slice(0, MAX_ITEMS);
    const modelDoubts = smart.modelError === "model found no foods";
    const resolutions: Resolution[] = [];
    const fits: (Fit | null)[] = [];
    let checking = useModel && smart.via === "model";
    let checkMs = 0;
    for (const item of items) {
      const rules = await resolveFood(me, item);
      if (!checking) {
        resolutions.push(rules);
        fits.push(null);
        continue;
      }
      try {
        const siblings = items.filter((x) => x !== item).flatMap((x) => x.tokens);
        const r = await resolveChecked(me, text, item, { rules, llm: logLlm(), siblings });
        resolutions.push(r);
        fits.push(r.fit);
        checkMs += r.judgeMs;
      } catch (e) {
        // The model stopped answering: keep the rules' answers for this and the remaining foods
        console.error("AI check failed, using the rules:", (e as Error).message);
        markModelDown();
        checking = false;
        resolutions.push(rules);
        fits.push(null);
      }
    }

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
      const fit = fits[i];
      if (!pick && !pickCustom) return { ...base, reason: null as Reason | null, fit, matched: false, needsCheck: true, food: null, amount: null, nutrients: null, log: null, alternatives };
      const entry = buildEntry(pick, pickCustom, item);
      // A typing slip like "1000 eggs" or "9999 g rice": still shown, but flagged
      const huge = entry.amount.grams > 3000 || entry.nutrients.kcal > 4000;
      const warning = huge ? "That is a very large amount. Check the number before adding it." : null;
      return { ...base, reason: r.reason, fit, matched: true, needsCheck: r.relaxed || fit === "close" || entry.amount.estimated || huge || modelDoubts, warning, ...entry, alternatives };
    });
    // The model read the sentence and found no food ("I went to the gym"): drop lines that matched nothing, flag the rest.
    // Lines that match nothing and offer nothing to pick from are not foods either ("asdfgh").
    const kept = out.filter((x, i) => (modelDoubts ? x.matched && !resolutions[i].relaxed : x.matched || x.alternatives.length > 0));
    const checked = fits.some((f) => f !== null);
    res.json({ meal: result.meal, items: kept, truncated: result.items.length > MAX_ITEMS, parser: smart.via, checked, parseMs: smart.ms, checkMs });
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

const askSchema = z.object({
  question: z.string({ error: "Type a question" }).transform((v) => v.trim()).pipe(z.string().min(2, "Type a question").max(300, "That question is too long")),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Send today's date"),
  meal: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACKS"]).nullable().optional(),
});

// POST /api/ai/ask { question, today, meal? } -> { intent, text, rows, note, foods?, suggestions?, follow, meal, date, via }
router.post("/ask", async (req, res) => {
  const parsed = askSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    res.json(await answerQuestion(req.userId as string, parsed.data.question, { today: parsed.data.today, meal: parsed.data.meal ?? null }));
  } catch (error) {
    console.error("POST /api/ai/ask failed:", error);
    res.status(500).json({ error: "Could not answer that. Try again." });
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