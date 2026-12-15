// The language model checks the food match. The rules and a wide database search collect real foods,
// then the model reads the person's own words and decides: is the first guess that food, is another entry better, or is none right?
// Calories and grams still come only from the database: the model chooses between rows, it never writes numbers.
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../prisma.js";
import { chatJson, llmConfig, LlmError, logLlm, type LlmConfig } from "./llm.js";
import { itemFromModel, type ParsedItem } from "./parseText.js";
import { resolveFood, type Resolution } from "./ground.js";

export type Fit = "same" | "close" | "none";
export type Judged = Resolution & { fit: Fit | null; judged: boolean; judgeMs: number; calls: number };

type Row = { id: string; name: string; brand: string | null; category: string | null; source: string; is_generic: boolean; kcal: number; has_count: boolean };
export type Scored = Row & { score: number; fromRules: boolean };

const squash = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
// Words that never help find a food on their own
const FILLER = new Set(["a", "an", "the", "of", "and", "with", "from", "on", "in", "for", "some", "my", "meal", "combo", "side", "order", "piece", "pieces", "serving", "plate", "bowl", "cup", "glass"]);
const SIZE = new Set(["large", "medium", "small", "regular", "little", "big", "extra", "mini", "jumbo", "giant", "footlong", "foot", "long", "inch", "half", "whole"]);
const wordsOf = (s: string) => s.toLowerCase().replace(/'s\b/g, "s").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !FILLER.has(w));
// "fries" must find "french fries" and "fry", "berries" must find "berry": every form is tried
const SYNONYMS: Record<string, string> = { bbq: "barbecue", mayo: "mayonnaise", donut: "doughnut", donuts: "doughnuts", chips: "fries", fries: "fries", ketchup: "catsup", yoghurt: "yogurt", omelette: "omelet", veggie: "vegetable", veg: "vegetable", choc: "chocolate", nigiri: "sushi", sashimi: "sushi", maki: "sushi" };
const forms = (w: string): string[] => {
  const out = new Set([w]);
  if (SYNONYMS[w]) out.add(SYNONYMS[w]);
  if (w.length > 4 && w.endsWith("ies")) {
    out.add(`${w.slice(0, -3)}y`);
    out.add(w.slice(0, -1));
  } else if (w.length > 3 && w.endsWith("es")) {
    out.add(w.slice(0, -2));
    out.add(w.slice(0, -1));
  } else if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) out.add(w.slice(0, -1));
  return Array.from(out).map(squash).filter((x) => x.length >= 2);
};
const hasWord = (text: string, w: string) => forms(w).some((f) => text.includes(f));
// Forms people rarely mean unless they say so
const ODD = ["powder", "babyfood", "baby food", "infant", "capsule", "dehydrated", "dry mix", "mix, dry", "concentrate", "substitute", "imitation", "seasoning", "as ingredient", "uncooked", "unprepared"];

// A different version of the food that people say out loud when they mean it ("diet coke", "protein bar", "white chocolate kitkat")
const VARIANT = ["protein", "nutrition", "formulated", "marathon", "diet", "light", "lite", "sugar free", "sugar-free", "zero", "white chocolate", "dark chocolate", "latte", "flavor", "flavour", "flavored", "ice cream", "glacée", "glacées", "dressing", "low fat", "lowfat", "reduced fat", "fat free", "nonfat", "decaf", "keto", "vegan", "meatless", "plant-based", "plant based", "vegetarian", "gluten free", "baby"];
const variantWords = (r: Row, said: string) => VARIANT.filter((v) => `${r.name} ${r.brand ?? ""}`.toLowerCase().includes(v) && !said.includes(v));

const TEXT = Prisma.sql`regexp_replace(lower(f.name || ' ' || coalesce(f.brand, '')), '[^a-z0-9]', '', 'g')`;

// Foods whose name or brand contains every word, ignoring spaces and punctuation ("mcdonalds" finds "McDONALD'S")
async function searchWords(words: string[], limit = 40): Promise<Row[]> {
  const parts = Array.from(new Set(words)).filter((w) => forms(w).length > 0).slice(0, 7);
  if (parts.length === 0) return [];
  const like = Prisma.join(parts.map((w) => Prisma.sql`(${Prisma.join(forms(w).map((f) => Prisma.sql`${TEXT} LIKE ${`%${f}%`}`), " OR ")})`), " AND ");
  return prisma.$queryRaw<Row[]>`
    SELECT f.id, f.name, f.brand, f.category, f.source::text AS source, f.is_generic, f.kcal::float8 AS kcal,
           EXISTS (SELECT 1 FROM food_portions p WHERE p.food_id = f.id AND p.label !~* '^[0-9./ ]*(serving|portion|package|container|cup|tablespoon|tbsp|teaspoon|tsp|oz|fl oz|g|ml|gram|guideline|quantity)') AS has_count
    FROM foods f
    WHERE ${like}
    ORDER BY (NOT f.is_generic), length(f.name), f.popularity DESC
    LIMIT ${limit}`;
}

async function rowsById(ids: string[]): Promise<Row[]> {
  if (ids.length === 0) return [];
  return prisma.$queryRaw<Row[]>`
    SELECT f.id, f.name, f.brand, f.category, f.source::text AS source, f.is_generic, f.kcal::float8 AS kcal,
           EXISTS (SELECT 1 FROM food_portions p WHERE p.food_id = f.id AND p.label !~* '^[0-9./ ]*(serving|portion|package|container|cup|tablespoon|tbsp|teaspoon|tsp|oz|fl oz|g|ml|gram|guideline|quantity)') AS has_count
    FROM foods f WHERE f.id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
}

// How well a row fits the words, before the model looks at it (only decides which rows the model sees, and their order)
// Dish words: a row that is a different dish than the one said ("chicken" -> "chicken caesar salad", "granola" -> "granola bar")
const DISH = ["salad", "sandwich", "soup", "pie", "pizza", "burger", "wrap", "taco", "burrito", "casserole", "stew", "curry", "sauce", "dip", "cake", "cookie", "bar", "drink", "shake", "smoothie", "juice", "nugget", "wing", "strips", "mix", "filling", "topping", "cereal", "chips", "roll", "spread", "pudding", "candy", "candies", "crisp", "cobbler", "tart", "jam", "jelly", "syrup", "pastry", "muffin", "pie"];
// A chain's own item ("LITTLE CAESARS, ...", "DENNY'S, ...") when no restaurant was named
const chainItem = (r: Row) => {
  const seg = r.name.split(",")[0].replace(/Mc/g, "MC");
  return /fast food|restaurant/i.test(r.category ?? "") && seg.length >= 3 && seg === seg.toUpperCase() && /[A-Z]{3}/.test(seg);
};

function relevance(r: Row, food: string[], brand: string[], plain: string[], counted = false): number {
  const text = squash(`${r.name} ${r.brand ?? ""}`);
  const name = squash(r.name);
  const share = (ws: string[]) => (ws.length ? ws.filter((w) => hasWord(text, w)).length / ws.length : 0);
  let s = 45 * share(food);
  if (food.length > 1 && name.includes(squash(food.join("")))) s += 15; // the words in order ("doublecheeseburger")
  if (brand.length && share(brand) === 1 && share(food) > 0) s += 30; // the brand counts only on a row that is that food
  s += 20 * share(plain);
  if (r.is_generic) s += 8;
  if (r.source === "USDA_FNDDS" || r.source === "USDA_SR_LEGACY") s += 4;
  const lower = `${r.name} ${r.brand ?? ""}`.toLowerCase();
  for (const w of ODD) if (lower.includes(w) && !food.includes(w) && !plain.includes(w)) s -= 18;
  s -= 12 * variantWords(r, [...food, ...plain].join(" ")).length;
  const saidAll = [...food, ...plain];
  s -= 15 * DISH.filter((d) => hasWord(name, d) && !saidAll.some((w) => forms(w).some((f) => forms(d).includes(f)))).length;
  if (!brand.length && chainItem(r)) s -= 12;
  if (counted && !r.has_count) s -= 15; // "4 oreos": a row with a size per cookie gives the right grams
  s -= Math.max(0, r.name.length - 40) / 10;
  return s;
}

const COOKING = ["scrambled", "fried", "grilled", "boiled", "baked", "roasted", "steamed", "poached", "toasted", "mashed", "smoked", "spicy", "crispy", "iced", "diet", "pepperoni"];

// The rows the model will see: the rules' pick for the person's words and for the plain words, plus wide searches
// with the brand, the dish and the plain words. Row 1 is the first guess.
export async function gather(userId: string, item: ParsedItem, rules: Resolution, max = 8, text = "", siblings: string[] = []): Promise<Scored[]> {
  const food = wordsOf([...(item.states ?? []), item.said ?? item.phrase].join(" "));
  const brand = wordsOf(item.brand ?? "");
  const plain = wordsOf(item.plain ?? "");
  const core = food.filter((w) => !SIZE.has(w));
  const queries: string[][] = [];
  if (brand.length) {
    queries.push([...brand, ...core]);
    if (core.length > 1) queries.push([...brand, core[core.length - 1]]); // "mcdonalds" + "burger"
  }
  // A cooking or topping word in the sentence that the reading dropped ("rice with grilled chicken" -> chicken)
  const said = text.toLowerCase();
  // Words just before the food in the sentence ("a subway TURKEY sub") often say which kind it is, even when the reading dropped them
  const allWords = said.split(/[^a-z0-9']+/).filter(Boolean);
  const headAt = core.length ? allWords.findIndex((w) => forms(w).some((f) => forms(core[core.length - 1]).includes(f))) : -1;
  const near = headAt > 0 ? allWords.slice(Math.max(0, headAt - 3), headAt).filter((w) => w.length > 2 && !FILLER.has(w) && !food.includes(w) && !brand.includes(w) && !siblings.some((x) => forms(x).includes(squash(w)) || forms(w).includes(squash(x))) && !/^(had|ate|got|have|was|then|just|like|some|this|that|and|the|for|with|grabbed|drank|i'm|im)$/.test(w)) : [];
  const sentenceCooking = COOKING.filter((w) => new RegExp(`\\b${w}\\b`).test(said));
  for (const w of sentenceCooking) if (!food.includes(w) && core.length) queries.push([w, core[core.length - 1]]);
  queries.push(core);
  if (core.length > 2) queries.push(core.slice(-2)); // the last two words name the dish most often
  if (plain.length) queries.push(plain);
  if (plain.length > 2) queries.push(plain.slice(-2));

  const pool = new Map<string, Row>();
  for (const q of queries) for (const r of await searchWords(q)) pool.set(r.id, r);
  // The rules on the plain words know the everyday staples ("coffee" -> brewed coffee, "white rice" -> cooked rice)
  const plainItem = item.plain ? itemFromModel(item.plain, item.quantity, item.unit) : null;
  const plainRules = plainItem ? await resolveFood(userId, plainItem) : null;
  const plainPick = plainRules?.chosen?.kind === "FOOD" ? plainRules.chosen.id : null;
  const ruleIds = [rules.chosen, ...rules.alternatives.slice(0, 3)].filter((x) => x?.kind === "FOOD").map((x) => x!.id);
  if (plainPick) ruleIds.push(plainPick);
  for (const r of await rowsById(ruleIds.filter((id) => !pool.has(id)))) pool.set(r.id, r);

  const seen = new Set<string>();
  const scored: Scored[] = [];
  for (const r of pool.values()) {
    const key = `${r.name.toLowerCase()}|${(r.brand ?? "").toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const fromRules = rules.chosen?.kind === "FOOD" && rules.chosen.id === r.id;
    const cooked = sentenceCooking.filter((w) => hasWord(squash(r.name), w)).length * 10; // "grilled" said -> grilled rows first
    const nearby = near.filter((w) => hasWord(squash(r.name), w)).length * 10;
    const bonus = (fromRules ? 12 : 0) + (r.id === plainPick ? 12 : 0) + cooked + nearby;
    const counted = item.quantity !== null && (item.unit === "count" || item.unit === "piece" || item.unit === "slice");
    scored.push({ ...r, fromRules, score: relevance(r, core.length ? core : food, brand, plain, counted) + bonus });
  }
  scored.sort((a, b) => b.score - a.score);

  // First guess: the named brand's own item when the search found one, otherwise what the rules chose, otherwise the best row
  const nameHasAll = (r: Row, ws: string[]) => ws.every((w) => hasWord(squash(r.name), w));
  const brandHit = brand.length ? scored.find((r) => variantWords(r, [...food, ...plain].join(" ")).length === 0 && brand.every((w) => hasWord(squash(`${r.name} ${r.brand ?? ""}`), w)) && nameHasAll(r, core)) : undefined;
  // A rules pick that does not even name the food ("Bread, black" for black coffee) is not a first guess, unless it is a hand-checked staple
  const heads = [core.at(-1), plain.at(-1)].filter((w): w is string => !!w);
  const namesFood = (r: Row) => heads.length === 0 || heads.some((h) => hasWord(squash(`${r.name} ${r.brand ?? ""}`), h));
  const saidText = [...food, ...plain, item.said ?? "", item.plain ?? ""].join(" ").toLowerCase();
  const plainKind = (r: Row) => variantWords(r, saidText).length === 0;
  const best = scored.find((r) => namesFood(r) && plainKind(r));
  // The rules' pick leads unless a clearly better row was found ("salmon nigiri": sushi with salmon, not a grilled salmon fillet)
  const rulesRow = scored.find((r) => r.fromRules && (rules.reason === "staple" || (namesFood(r) && plainKind(r))) && (!best || rules.reason === "staple" || r.score >= best.score - 10));
  const first = brandHit ?? rulesRow ?? best ?? scored.find(namesFood) ?? scored[0];
  // Then a varied list: at most two rows of the same kind ("Hamburger, on white bun, ..." five times does not help)
  const out: Scored[] = first ? [first] : [];
  const kind = (r: Row) => `${(r.brand ?? "").toLowerCase()}|${r.name.toLowerCase().split(",").slice(0, 2).join(",").trim()}`;
  const perKind = new Map<string, number>(first ? [[kind(first), 1]] : []);
  for (const r of scored) {
    if (out.length >= max) break;
    if (r === first) continue;
    const k = kind(r);
    if ((perKind.get(k) ?? 0) >= 2) continue;
    perKind.set(k, (perKind.get(k) ?? 0) + 1);
    out.push(r);
  }
  return out;
}

const entryText = (r: Row) => `${r.name}${r.brand ? ` (brand: ${r.brand})` : ""}, ${Math.round(r.kcal)} kcal per 100 g`;
const foodText = (item: ParsedItem) => [item.said ?? item.phrase, item.brand ? `from ${item.brand}` : ""].filter(Boolean).join(" ");

const CHECK_SYSTEM = `You check one line of a food diary. You get the person's own words, the food to log, and one entry from a food database.
Answer "yes" if the entry is that food: the same dish or drink, as it is usually eaten. Different database wording is fine. If they named a restaurant or brand, the generic dish is still "yes" only when it is the same dish.
Answer "close" if it is a similar food that would be a fair stand-in (same kind of dish, similar calories) but not exactly what they had.
Answer "no" if it is a different food. A product that only shares a word is a different food: a coffee capsule is not a coffee drink, rice crackers are not toast, black bread is not black coffee, a protein bar is not a chocolate bar, a hamburger is not a chicken burger, a dish is not its main ingredient alone (salmon nigiri is sushi, not a salmon fillet; half a roast chicken is not a chicken salad). Raw ingredients, powders, dry mixes and baby food are "no" unless they said so.
Answer JSON only: {"answer": "yes" | "close" | "no"}.`;

const CHOOSE_SYSTEM = `You fix one line of a food diary. You get the person's own words, the food to log, and numbered entries from a food database.
Pick the entry that is that food, as it is usually eaten: the restaurant's or brand's own item if they named one, the right dish, the cooking they said (scrambled, grilled, fried).
A product that only shares a word is a different food: a coffee capsule is not a coffee drink, rice crackers are not toast, black bread is not black coffee, a protein bar is not a chocolate bar, a dish is not its main ingredient alone (salmon nigiri is sushi, not a salmon fillet). Raw ingredients, powders, dry mixes and baby food are wrong unless they said so.
fit "same": the entry is that food. fit "close": nothing is exactly that food, but this one is a fair stand-in with similar calories. fit "none": nothing fits, pick 0.
Answer JSON only: {"pick": <entry number>, "fit": "same" | "close" | "none"}.`;

const judgeConfig = (override: Partial<LlmConfig>) => llmConfig({ ...logLlm(), ...override });

function parseJson(content: string): Record<string, unknown> {
  try {
    return JSON.parse(content) as Record<string, unknown>;
  } catch {
    throw new LlmError("Model did not return JSON");
  }
}

// Step 1: is the first guess that food?
export async function checkFirst(text: string, item: ParsedItem, row: Row, override: Partial<LlmConfig> = {}): Promise<"yes" | "close" | "no"> {
  const user = `Their words: "${text}"\nFood to log: ${foodText(item)}\nEntry: ${entryText(row)}`;
  const format = { type: "object", properties: { answer: { type: "string", enum: ["yes", "close", "no"] } }, required: ["answer"] };
  const json = parseJson(await chatJson(judgeConfig(override), [{ role: "system", content: CHECK_SYSTEM }, { role: "user", content: user }], format, { num_predict: 12 }));
  const answer = (["yes", "close", "no"] as const).find((a) => a === json.answer);
  if (!answer) throw new LlmError("Model answer had the wrong shape");
  return answer;
}

// Step 2: which entry is it, then?
export async function choose(text: string, item: ParsedItem, rows: Row[], override: Partial<LlmConfig> = {}): Promise<{ pick: number; fit: Fit }> {
  const user = `Their words: "${text}"\nFood to log: ${foodText(item)}${item.plain ? ` (in plain words: ${item.plain})` : ""}\nEntries:\n${rows.map((r, i) => `${i + 1}. ${entryText(r)}`).join("\n")}`;
  const format = {
    type: "object",
    properties: { pick: { type: "integer", enum: Array.from({ length: rows.length + 1 }, (_, i) => i) }, fit: { type: "string", enum: ["same", "close", "none"] } },
    required: ["pick", "fit"],
  };
  const json = parseJson(await chatJson(judgeConfig(override), [{ role: "system", content: CHOOSE_SYSTEM }, { role: "user", content: user }], format, { num_predict: 24 }));
  const pick = Number(json.pick);
  const fit = (["same", "close", "none"] as const).find((f) => f === json.fit);
  if (!Number.isInteger(pick) || pick < 0 || pick > rows.length || !fit) throw new LlmError("Model answer had the wrong shape");
  return pick === 0 || fit === "none" ? { pick: 0, fit: "none" } : { pick, fit };
}

export type Verdict = { pick: number; fit: Fit; calls: number; ms: number; first: "yes" | "close" | "no" };

export async function judge(text: string, item: ParsedItem, rows: Scored[], override: Partial<LlmConfig> = {}): Promise<Verdict> {
  const started = Date.now();
  const first = await checkFirst(text, item, rows[0], override);
  if (first === "yes" || rows.length === 1) return { pick: first === "no" ? 0 : 1, fit: first === "yes" ? "same" : first === "close" ? "close" : "none", calls: 1, ms: Date.now() - started, first };
  const c = await choose(text, item, rows, override);
  // The first guess was a fair stand-in and the model jumped to a row that fits the words much worse: keep the first guess
  if (first === "close" && c.pick > 1 && rows[c.pick - 1].score < rows[0].score - 10) return { pick: 1, fit: "close", calls: 2, ms: Date.now() - started, first };
  // The first guess was a fair stand-in and nothing better was found: keep it, marked to check
  if (c.pick === 0 && first === "close") return { pick: 1, fit: "close", calls: 2, ms: Date.now() - started, first };
  // The model said the first guess is a different food and then chose it anyway: trust the first answer
  if (c.pick === 1 && first === "no") return { pick: 0, fit: "none", calls: 2, ms: Date.now() - started, first };
  return { ...c, calls: 2, ms: Date.now() - started, first };
}

const CONDIMENT = ["sauce", "dip", "syrup", "jam", "jelly", "spread", "topping", "dressing"];

// The database name holds the typed words and nothing else, plurals aside
function sameWords(name: string, tokens: string[]): boolean {
  const stem = (w: string) => w.replace(/(ies|es|s)$/, "");
  const have = new Set(wordsOf(name).map(stem));
  const want = new Set(tokens.filter((t) => t.length > 1 && !FILLER.has(t)).map(stem));
  return want.size > 0 && have.size === want.size && [...want].every((w) => have.has(w));
}

// The rules' answer, checked by the model. Past choices and the person's own foods are kept as they are.
export async function resolveChecked(userId: string, text: string, item: ParsedItem, opts: { llm?: Partial<LlmConfig>; rules?: Resolution; siblings?: string[] } = {}): Promise<Judged> {
  const rules = opts.rules ?? (await resolveFood(userId, item));
  const skip = { ...rules, fit: null, judged: false, judgeMs: 0, calls: 0 };
  if (rules.reason === "history" || rules.reason === "custom") return skip;
  // Everyday foods with a hand-checked meaning ("toast", "apple", "2% milk") are kept: tests showed the model only adds mistakes there.
  // A named brand still goes to the model, since the person may mean that brand's own item.
  if (rules.reason === "staple" && !item.brand) return skip;
  // A one-word food ("sauce") often lost the word before it in the sentence ("bbq sauce", "turkey sub"): put it back
  const siblings = opts.siblings ?? [];
  if (item.tokens.length === 1) {
    const words = text.toLowerCase().replace(/'s\b/g, "s").split(/[^a-z0-9]+/).filter(Boolean);
    const at = words.findIndex((w) => forms(w).some((f) => forms(item.tokens[0]).includes(f)));
    const prev = at > 0 ? words[at - 1] : "";
    const skipWord = !prev || /^\d/.test(prev) || FILLER.has(prev) || SIZE.has(prev) || /^(had|ate|got|have|was|then|just|like|this|that|some|grabbed|drank|eat|ate|any|no|few|couple|more|less|two|three|four|five|one|half)$/.test(prev);
    const isBrand = wordsOf(item.brand ?? "").includes(prev);
    const isSibling = siblings.some((x) => forms(x).includes(squash(prev)) || forms(prev).includes(squash(x)));
    if (!skipWord && !isBrand && !isSibling && !(item.states ?? []).includes(prev)) item = { ...item, said: `${prev} ${item.said ?? item.phrase}` };
  }
  const rows = await gather(userId, item, rules, 8, text, siblings);
  if (rows.length === 0) return skip;
  // The rules' food is named with exactly the words typed ("caramel syrup" -> "Caramel Syrup"): nothing for the model to decide
  if (!item.brand && rows[0].fromRules && sameWords(rows[0].name, item.tokens)) return skip;
  // Another candidate is named with exactly those words ("parmesan cheese" -> "Parmesan Cheese", below "Garlic bread with parmesan"): take it
  // Whole dishes ("falafel wrap") still go to the model, which knows a restaurant wrap from a small packaged one
  const dish = item.tokens.some((t) => DISH.includes(t) && !CONDIMENT.includes(t));
  const exact = !item.brand && !dish && item.tokens.length >= 2 ? rows.find((r) => sameWords(r.name, item.tokens)) : undefined;
  if (exact) {
    const rest = rows.filter((r) => r.id !== exact.id).map((r) => ({ kind: "FOOD" as const, id: r.id }));
    const customAlts = rules.alternatives.filter((a) => a.kind === "CUSTOM");
    return { ...rules, fit: null, judged: false, judgeMs: 0, calls: 0, chosen: { kind: "FOOD", id: exact.id }, reason: exact.fromRules ? rules.reason : "match", alternatives: [...customAlts, ...rest].slice(0, 8), relaxed: false };
  }
  const v = await judge(text, item, rows, opts.llm);
  const others = rows.map((r) => ({ kind: "FOOD" as const, id: r.id }));
  const customAlts = rules.alternatives.filter((a) => a.kind === "CUSTOM");
  const base = { fit: v.fit, judged: true, judgeMs: v.ms, calls: v.calls };
  if (v.pick === 0) {
    // Rejected: nothing is chosen, the person picks from the best rows
    // The first guess was turned down, so it goes last; the rest keep their order (best fit to the words first)
    return { ...rules, ...base, chosen: null, reason: null, alternatives: [...customAlts, ...others.slice(1), others[0]].slice(0, 8), relaxed: true };
  }
  const chosen = rows[v.pick - 1];
  // They named a brand and this is not its item: at best a stand-in, so they are asked to check it
  const brandWords = wordsOf(item.brand ?? "");
  if (v.fit === "same" && brandWords.length && !brandWords.every((w) => hasWord(squash(`${chosen.name} ${chosen.brand ?? ""}`), w))) base.fit = "close";
  return {
    ...rules,
    ...base,
    chosen: { kind: "FOOD", id: chosen.id },
    reason: chosen.fromRules ? rules.reason : "match",
    alternatives: [...customAlts, ...others.filter((o) => o.id !== chosen.id)].slice(0, 8),
    relaxed: base.fit === "close",
  };
}
