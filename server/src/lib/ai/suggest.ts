// Meal suggestions: a hand-picked pool of everyday foods plus the person's own usual foods, ranked by how well they fit what is left today.
// Every number comes from the food database; nothing here is written by the language model.
import { prisma } from "../prisma.js";
import { parseText, type ParsedItem } from "./parseText.js";
import { resolveFood } from "./ground.js";
import { amountLabel, buildEntry, loadFoods, type FoodFull } from "./entry.js";
import { type DayEntry, type Goal, type Macros, type Meal, type Totals, usualFoods } from "./diary.js";
import type { Prefs } from "./understand.js";

// label ; what to look up ; tags
// roles: main (protein base), side (carb), veg, fruit, single (works alone) | meals: b l d s | diet: meat fish dairy egg nuts gluten
export const POOL = `
Scrambled eggs ; 2 scrambled eggs ; main b egg
Boiled eggs ; 2 hard boiled eggs ; main b s single egg
Greek yogurt ; 1 cup greek yogurt ; main b s single dairy
Cottage cheese ; 1 cup cottage cheese ; main b s single dairy
Oatmeal ; 1 cup oatmeal ; side b single gluten
Whole wheat toast ; 2 slices whole wheat bread ; side b gluten
Milk ; 1 cup milk ; side b s single dairy
Banana ; 1 banana ; fruit b s single
Apple ; 1 apple ; fruit b s single
Orange ; 1 orange ; fruit b s single
Strawberries ; 1 cup strawberries ; fruit b s single
Blueberries ; 1 cup blueberries ; fruit b s single
Grapes ; 1 cup grapes ; fruit s single
Almonds ; 28 g almonds ; s single nuts
Peanut butter ; 2 tbsp peanut butter ; s single nuts
Popcorn ; 3 cups popcorn ; s single
Baby carrots ; 1 cup carrots ; s single
Hummus ; 3 tbsp hummus ; s single
Cheddar cheese ; 28 g cheddar cheese ; s single dairy
Chicken breast ; 150 g chicken breast ; main l d meat
Turkey breast ; 150 g turkey breast ; main l d meat
Lean beef steak ; 150 g beef steak ; main l d meat
Salmon ; 150 g salmon ; main l d fish
Cod ; 150 g cooked cod ; main l d fish
Tuna ; 1 can tuna ; main l d fish
Shrimp ; 150 g shrimp ; main l d fish
Tofu ; 150 g tofu ; main l d
Lentils ; 1 cup lentils ; main l d
Chickpeas ; 1 cup chickpeas ; main l d
Black beans ; 1 cup black beans ; main l d
Scrambled eggs ; 3 scrambled eggs ; main l d egg
Brown rice ; 1 cup brown rice ; side l d
White rice ; 1 cup rice ; side l d
Pasta ; 1 cup pasta ; side l d gluten
Quinoa ; 1 cup quinoa ; side l d
Sweet potato ; 1 medium sweet potato ; side l d
Potato ; 1 medium potato ; side l d
Bread ; 2 slices bread ; side l d gluten
Broccoli ; 1 cup broccoli ; veg l d
Green beans ; 1 cup green beans ; veg l d
Spinach ; 2 cups spinach ; veg l d
Carrots ; 1 cup carrots ; veg l d
Tomato ; 1 medium tomato ; veg l d
Cucumber ; 1 cup cucumber ; veg l d
`;

type Role = "main" | "side" | "veg" | "fruit" | "single";
type PoolDef = { label: string; phrase: string; roles: Set<Role>; meals: Set<Meal>; diet: Set<string> };
type Entry = ReturnType<typeof buildEntry>;
type Variant = { scale: number; entry: Entry };
export type Pooled = PoolDef & { food: FoodFull; item: ParsedItem; variants: Variant[]; relaxed: boolean };

const MEAL_LETTER: Record<string, Meal> = { b: "BREAKFAST", l: "LUNCH", d: "DINNER", s: "SNACKS" };
const ROLES = new Set(["main", "side", "veg", "fruit", "single"]);
const DIET = new Set(["meat", "fish", "dairy", "egg", "nuts", "gluten"]);
export const SCALES = [0.5, 0.75, 1, 1.25, 1.5, 2];

export const poolDefs = (): PoolDef[] =>
  POOL.split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [label, phrase, tags = ""] = l.split(";").map((x) => x.trim());
      const t = tags.split(/\s+/);
      return {
        label,
        phrase,
        roles: new Set(t.filter((x) => ROLES.has(x)) as Role[]),
        meals: new Set(t.filter((x) => MEAL_LETTER[x]).map((x) => MEAL_LETTER[x])),
        diet: new Set(t.filter((x) => DIET.has(x))),
      };
    });

const NOBODY = "00000000-0000-0000-0000-000000000000";
let cache: { at: number; list: Pooled[] } | null = null;

// Looks every pool line up in the food database once (and again every hour)
export async function loadPool(force = false): Promise<Pooled[]> {
  if (!force && cache && Date.now() - cache.at < 3_600_000) return cache.list;
  const defs = poolDefs();
  const resolved: { def: PoolDef; item: ParsedItem; id: string; relaxed: boolean }[] = [];
  for (const def of defs) {
    const item = parseText(def.phrase).items[0];
    if (!item) continue;
    const r = await resolveFood(NOBODY, item);
    if (r.chosen?.kind === "FOOD") resolved.push({ def, item, id: r.chosen.id, relaxed: r.relaxed });
  }
  const foods = await loadFoods(Array.from(new Set(resolved.map((r) => r.id))));
  const list: Pooled[] = [];
  for (const r of resolved) {
    const food = foods.get(r.id);
    if (!food) continue;
    // Sensible portions only: whole or half items, quarter cups, 5 g steps
    const base = r.item.quantity ?? 1;
    const step = r.item.unit === "g" || r.item.unit === "ml" ? 5 : r.item.unit === "cup" || r.item.unit === "tbsp" ? 0.25 : 0.5;
    const seen = new Set<number>();
    const variants: Variant[] = [];
    for (const scale of SCALES) {
      const q = scale === 1 ? base : Math.max(step, Math.round((base * scale) / step) * step); // the serving as written stays exact
      if (seen.has(q)) continue;
      seen.add(q);
      variants.push({ scale: q / base, entry: buildEntry(food, null, { ...r.item, quantity: q }) });
    }
    list.push({ ...r.def, food, item: r.item, variants, relaxed: r.relaxed });
  }
  cache = { at: Date.now(), list };
  return list;
}
export const clearPool = () => {
  cache = null;
};

// ---- ranking ----

export type SuggestedItem = { name: string; foodName: string; amountText: string; nutrients: Macros; food: Entry["food"]; log: Entry["log"]; estimated: boolean };
export type Suggestion = { title: string; kind: "usual" | "meal" | "single"; nutrients: Macros; why: string[]; score: number; meal: Meal; items: SuggestedItem[] };
export type SuggestResult = { meal: Meal; target: { kcal: number; protein: number }; remaining: Macros; note: string | null; suggestions: Suggestion[] };

const r1 = (x: number) => Math.round(x * 10) / 10;
const sumN = (xs: Macros[]): Macros => ({ kcal: r1(xs.reduce((a, x) => a + x.kcal, 0)), protein: r1(xs.reduce((a, x) => a + x.protein, 0)), carbs: r1(xs.reduce((a, x) => a + x.carbs, 0)), fat: r1(xs.reduce((a, x) => a + x.fat, 0)) });

const DIET_WORDS: Record<string, RegExp> = {
  meat: /\b(chicken|beef|pork|steak|turkey|ham|bacon|sausage|lamb|burger|meat|salami|veal)\b/i,
  fish: /\b(fish|salmon|tuna|cod|shrimp|prawn|tilapia|sardine|crab|lobster|seafood)\b/i,
  dairy: /\b(milk|cheese|yogurt|yoghurt|butter|cream|whey|ice cream|dairy)\b/i,
  egg: /\b(egg|eggs|omelet|omelette)\b/i,
  nuts: /\b(almond|peanut|walnut|cashew|pecan|pistachio|hazelnut|nuts?)\b/i,
  gluten: /\b(bread|toast|pasta|noodle|wheat|barley|rye|cracker|cereal|flour|bagel|couscous|oat)\b/i,
};
const allowed = (name: string, tags: Set<string>, prefs: Prefs) => prefs.exclude.every((x) => !tags.has(x) && !DIET_WORDS[x]?.test(name));

const amountText = (e: Entry) => amountLabel(e.amount);
const toItem = (label: string, e: Entry): SuggestedItem => ({ name: label, foodName: e.food.name, amountText: amountText(e), nutrients: e.nutrients, food: e.food, log: e.log, estimated: e.amount.estimated });

type Combo = { parts: { p: Pooled; v: Variant }[]; usual?: false } | { usual: true; item: SuggestedItem; foodId: string; times: number };

export async function suggestMeals(input: { userId: string; today: Date; meal: Meal; goal: Goal; eaten: Totals; entries: DayEntry[]; prefs: Prefs; limit?: number }): Promise<SuggestResult> {
  const { goal, eaten, entries, prefs, meal } = input;
  const limit = input.limit ?? 5;
  const remaining: Macros = { kcal: r1(goal.kcal - eaten.kcal), protein: r1(goal.protein - eaten.protein), carbs: r1(goal.carbs - eaten.carbs), fat: r1(goal.fat - eaten.fat) };

  // How big should this meal be?
  const unlogged = (["BREAKFAST", "LUNCH", "DINNER"] as Meal[]).filter((m) => !entries.some((e) => e.meal === m));
  const sharing = Math.max(1, unlogged.filter((m) => m !== meal).length + (meal === "SNACKS" ? 0 : 1));
  let note: string | null = null;
  let targetKcal: number;
  if (remaining.kcal <= 0) {
    targetKcal = 150;
    note = "You have reached your calorie goal for today, so these are light options.";
  } else if (meal === "SNACKS") targetKcal = Math.min(250, Math.max(100, remaining.kcal * 0.35));
  else targetKcal = Math.min(900, Math.max(250, remaining.kcal / sharing));
  if (prefs.light) targetKcal = Math.min(targetKcal, 200);
  if (prefs.maxKcal) targetKcal = Math.min(targetKcal, prefs.maxKcal);
  const cap = prefs.maxKcal ?? (remaining.kcal > 0 ? Math.max(remaining.kcal * 1.05, 120) : 220);
  const proteinTarget = remaining.protein > 0 ? remaining.protein * Math.min(1, targetKcal / Math.max(remaining.kcal, targetKcal)) : 0;
  const todayIds = new Set(entries.map((e) => e.foodId).filter(Boolean) as string[]);

  const pool = (await loadPool()).filter((p) => !p.relaxed && allowed(`${p.label} ${p.food.name}`, p.diet, prefs));
  const nearest = (p: Pooled, s: number) => p.variants.reduce((best, v) => (Math.abs(v.scale - s) < Math.abs(best.scale - s) ? v : best), p.variants[0]);
  const has = (p: Pooled, r: Role) => p.roles.has(r);
  const inMeal = (p: Pooled) => p.meals.has(meal);

  // Build the candidate plates for this kind of meal
  const combos: Combo[] = [];
  const add = (...ps: Pooled[]) => {
    const [first, ...rest] = ps;
    const seenScale = new Set<Variant>();
    for (const s of first.roles.has("main") || first.roles.has("single") ? (ps.length === 1 ? [0.5, 0.75, 1, 1.5] : [0.75, 1, 1.25, 1.5]) : [1]) {
      const v = nearest(first, s);
      if (!v || seenScale.has(v)) continue;
      seenScale.add(v);
      combos.push({ parts: [{ p: first, v }, ...rest.map((p) => ({ p, v: nearest(p, 1) }))] });
    }
  };
  if (meal === "SNACKS") {
    pool.filter((p) => inMeal(p) && has(p, "single")).forEach((p) => add(p));
    // "a snack with chicken": a small portion of the food asked for, even when it is usually a main
    const wanted = (p: Pooled) => prefs.include.some((w) => `${p.label} ${p.food.name}`.toLowerCase().includes(w));
    pool.filter((p) => !inMeal(p) && has(p, "main") && wanted(p)).forEach((p) => add(p));
  } else if (meal === "BREAKFAST") {
    const mains = pool.filter((p) => inMeal(p) && has(p, "main"));
    const sides = pool.filter((p) => inMeal(p) && has(p, "side") && !has(p, "main"));
    const fruits = pool.filter((p) => inMeal(p) && has(p, "fruit"));
    for (const m of mains) {
      add(m);
      for (const f of fruits) add(m, f);
      for (const s of sides) {
        add(m, s);
        for (const f of fruits.slice(0, 4)) add(m, s, f);
      }
    }
    pool.filter((p) => inMeal(p) && has(p, "single") && !has(p, "main") && !has(p, "fruit")).forEach((p) => add(p));
  } else {
    const mains = pool.filter((p) => inMeal(p) && has(p, "main"));
    const sides = pool.filter((p) => inMeal(p) && has(p, "side"));
    const vegs = pool.filter((p) => inMeal(p) && has(p, "veg"));
    for (const m of mains) {
      for (const v of vegs) {
        add(m, v);
        for (const s of sides) add(m, s, v);
      }
      for (const s of sides) add(m, s);
    }
  }

  // The person's own usual foods for this meal
  const usual = await usualFoods(input.userId, input.today, meal);
  if (usual.length > 0) {
    const foods = await loadFoods(usual.map((u) => u.foodId));
    for (const u of usual) {
      const food = foods.get(u.foodId);
      if (!food || !allowed(food.name, new Set(), prefs)) continue;
      const grams = Math.max(5, Math.round(u.grams / 5) * 5);
      const e = buildEntry(food, null, { quantity: grams, unit: "g", phrase: food.name.toLowerCase(), tokens: [], states: [] });
      combos.push({ usual: true, item: toItem(food.name, e), foodId: food.id, times: u.times });
    }
  }

  // Score
  const scored = combos.flatMap((c) => {
    const items = "usual" in c && c.usual ? [c.item] : (c as { parts: { p: Pooled; v: Variant }[] }).parts.map(({ p, v }) => toItem(p.label, v.entry));
    const n = sumN(items.map((i) => i.nutrients));
    if (n.kcal > cap || n.kcal < 40) return [];
    const ids = "usual" in c && c.usual ? [c.foodId] : (c as { parts: { p: Pooled }[] }).parts.map((x) => x.p.food.id);

    const kcalFit = 1 - Math.min(1, Math.abs(n.kcal - targetKcal) / targetKcal);
    const proteinFit = proteinTarget > 0 ? Math.min(1, n.protein / proteinTarget) : Math.min(1, n.protein / 20);
    let score = 40 * kcalFit + (prefs.highProtein ? 50 : 35) * proteinFit;
    // Stay inside the macros that are left, scaled to this meal's share
    const share = Math.min(1, targetKcal / Math.max(remaining.kcal, targetKcal));
    if (remaining.carbs > 0 && n.carbs > remaining.carbs * Math.max(share, 0.4) * 1.4) score -= 10;
    if (remaining.fat > 0 && n.fat > remaining.fat * Math.max(share, 0.4) * 1.4) score -= 10;
    if (prefs.lowCarb) score -= Math.max(0, (n.carbs * 4) / Math.max(n.kcal, 1) - 0.2) * 60;
    if (prefs.lowFat) score -= Math.max(0, (n.fat * 9) / Math.max(n.kcal, 1) - 0.25) * 60;
    if (prefs.highProtein) score += Math.min(10, ((n.protein * 4) / Math.max(n.kcal, 1)) * 25);
    // "with chicken": ideas that contain it come first
    if (prefs.include.length > 0) {
      const names = items.map((i) => `${i.name} ${i.foodName}`.toLowerCase()).join(" ");
      const hits = prefs.include.filter((w) => names.includes(w)).length;
      score += hits > 0 ? 15 + 35 * hits : -20;
    }
    const isUsual = "usual" in c && c.usual;
    if (isUsual) score += 8 + Math.min(6, (c as { times: number }).times);
    if (ids.some((id) => todayIds.has(id))) score -= 15;
    if (!isUsual && (c as { parts: unknown[] }).parts.length >= 2) score += 3; // a plate feels like a meal
    return [{ c, items, n, ids, score, isUsual }];
  });
  scored.sort((a, b) => b.score - a.score);

  // Take the best few, but not the same main food twice
  const picked: typeof scored = [];
  const usedMain = new Set<string>();
  for (const s of scored) {
    if (usedMain.has(s.ids[0])) continue;
    usedMain.add(s.ids[0]);
    picked.push(s);
    if (picked.length === limit) break;
  }

  const suggestions: Suggestion[] = picked.map((s) => {
    const why: string[] = [];
    if (remaining.protein > 0 && s.n.protein >= 10) why.push(`${Math.round(s.n.protein)} g protein, ${Math.min(100, Math.round((s.n.protein / remaining.protein) * 100))}% of what you have left`);
    else why.push(`${Math.round(s.n.protein)} g protein`);
    if (remaining.kcal > 0) why.push(`${Math.round(s.n.kcal)} kcal of your ${Math.round(remaining.kcal)} kcal left`);
    if (s.isUsual) why.push(`one of your usual ${meal.toLowerCase()} foods`);
    if (prefs.highProtein && (s.n.protein * 4) / Math.max(s.n.kcal, 1) >= 0.3) why.push("high in protein for its calories");
    return {
      title: s.items.map((i) => i.name).join(" + "),
      kind: s.isUsual ? "usual" : s.items.length > 1 ? "meal" : "single",
      nutrients: s.n,
      why,
      score: Math.round(s.score),
      meal,
      items: s.items,
    };
  });
  return { meal, target: { kcal: Math.round(targetKcal), protein: Math.round(proteinTarget) }, remaining, note, suggestions };
}