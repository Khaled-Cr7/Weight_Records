// Finds the database food a phrase most likely means. Numbers always come from the database, never from a guess.
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../prisma.js";
import { phraseKey, type ParsedItem } from "./parseText.js";
import { STAPLE_WORDS, findStaple, type Staple } from "./staples.js";

export type Cand = { id: string; name: string; brand: string | null; category: string | null; source: string; isGeneric: boolean; popularity: number };
export type Reason = "history" | "custom" | "staple" | "match";

const regexEscape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// "strawberry" must also find "Strawberries"
const tokenPattern = (t: string) => (t.length > 3 && t.endsWith("y") ? `${regexEscape(t.slice(0, -1))}(y|ies)` : regexEscape(t));

// What the user said -> words in USDA names that show it ("hard-boiled" egg = "boiled")
const STATE_QUERY: Record<string, string[]> = {
  raw: ["raw"], fresh: ["raw"], "hard-boiled": ["boiled"], boiled: ["boiled"], fried: ["fried"], grilled: ["grilled"], baked: ["baked"],
  roasted: ["roasted"], steamed: ["steamed"], scrambled: ["scrambled"], poached: ["poached"], toasted: ["toasted"], canned: ["canned"],
  frozen: ["frozen"], dried: ["dried"], smoked: ["smoked"], cooked: ["cooked"],
};
const STATE_BOOST: Record<string, string[]> = {
  ...STATE_QUERY,
  "hard-boiled": ["hard-boiled", "boiled"], boiled: ["boiled", "cooked"], fried: ["fried", "pan-fried"], grilled: ["grilled", "broiled"],
  steamed: ["steamed", "cooked"], cooked: ["cooked", "boiled", "baked", "roasted", "grilled", "steamed", "broiled", "stewed"],
};
const COOKED_WORDS = ["cooked", "boiled", "baked", "roasted", "grilled", "broiled", "steamed", "stewed"];

// Forms people rarely mean when they type a plain food name
const UNWANTED = ["dried", "dehydrated", "powder", "canned", "frozen", "babyfood", "baby", "infant", "formula", "substitute", "imitation", "flavored", "restaurant", "fast", "school", "sauce", "gravy", "soup", "salad", "sandwich", "pie", "cake", "cookie", "flour", "juice", "oil", "jelly", "jam", "candy", "chips", "bar", "drink", "mix", "dip", "spread", "pudding", "ingredient", "ingredients"];
const NEEDS_COOKING = /poultry|beef|pork|lamb|veal|game|finfish|shellfish|sausage|luncheon|cereal grains|pasta|legume|egg|fish|meat|chicken|turkey/i;
const SOURCE_RANK: Record<string, number> = { USDA_FNDDS: 12, USDA_SR_LEGACY: 8, USDA_FOUNDATION: 6, OPEN_FOOD_FACTS: 0 };

const wordRe = new Map<string, RegExp>();
function hasWord(text: string, word: string): boolean {
  let re = wordRe.get(word);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9])${tokenPattern(word)}(s|es)?([^a-z0-9]|$)`);
    wordRe.set(word, re);
  }
  return re.test(text);
}

const singularWords = (s: string) => s.split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.endsWith("ies") && w.length > 4 ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w)).join(" ");

type Ctx = { tokens: string[]; want: string[]; wantRaw: boolean; prefer: string[]; cookedByDefault: boolean };

export function scoreCandidate(c: Cand, ctx: Ctx): number {
  const name = c.name.toLowerCase();
  const segs = name.split(",").map((s) => s.trim());
  const phrase = ctx.tokens.join(" ");
  const head = singularWords(segs[0] ?? "");
  let s = 0;
  if (c.isGeneric) s += 30;
  s += SOURCE_RANK[c.source] ?? 0;
  // A packaged product with the same name must not beat a basic food: exact-name bonuses are small for products
  if (singularWords(name) === phrase) s += c.isGeneric ? 100 : 10;
  else if (head === phrase) s += c.isGeneric ? 45 : 5;
  else if (head.startsWith(`${phrase} `) || head.startsWith(phrase)) s += c.isGeneric ? 20 : 3;
  else if (ctx.tokens.every((t) => hasWord(`${segs[0] ?? ""} ${segs[1] ?? ""}`, t))) s += 10;
  s -= Math.max(0, segs.length - 3) * 2;
  for (const w of UNWANTED) if (hasWord(name, w) && !ctx.tokens.includes(w) && !ctx.want.includes(w)) s -= 15;
  if (ctx.want.length > 0) {
    if (ctx.want.some((w) => hasWord(name, w))) s += 25;
    if (ctx.wantRaw ? COOKED_WORDS.some((w) => hasWord(name, w)) : hasWord(name, "raw")) s -= 15;
  } else if (ctx.cookedByDefault && NEEDS_COOKING.test(`${c.category ?? ""} ${name}`)) {
    if (hasWord(name, "raw")) s -= 20;
    if (COOKED_WORDS.some((w) => hasWord(name, w))) s += 8;
  }
  for (const p of ctx.prefer) if (name.includes(p.replace(/_/g, " "))) s += 8;
  s += Math.min(c.popularity, 50) / 10;
  return s;
}

async function candidates(tokens: string[], exclude: string[]): Promise<Cand[]> {
  if (tokens.length === 0) return [];
  const must = Prisma.join(tokens.map((t) => Prisma.sql`f.name ~* ${`(^|[^a-z0-9])${tokenPattern(t)}`}`), " AND ");
  const notWanted = exclude.length > 0 ? Prisma.sql`AND NOT (${Prisma.join(exclude.map((t) => Prisma.sql`f.name ~* ${`(^|[^a-z0-9])${tokenPattern(t)}`}`), " OR ")})` : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: string; name: string; brand: string | null; category: string | null; source: string; is_generic: boolean; popularity: number }[]>`
    SELECT f.id, f.name, f.brand, f.category, f.source::text AS source, f.is_generic, f.popularity
    FROM foods f
    WHERE ${must} ${notWanted}
    ORDER BY (NOT f.is_generic), length(f.name), f.popularity DESC
    LIMIT 150`;
  return rows.map((r) => ({ id: r.id, name: r.name, brand: r.brand, category: r.category, source: r.source, isGeneric: r.is_generic, popularity: r.popularity }));
}

export type Resolution = {
  reason: Reason | null;
  staple: Staple | null;
  chosen: { kind: "FOOD" | "CUSTOM"; id: string } | null;
  alternatives: { kind: "FOOD" | "CUSTOM"; id: string }[];
  relaxed: boolean; // true = only part of the phrase matched, so the person should check it
};

const uniqueByName = (list: Cand[]) => {
  const seen = new Set<string>();
  return list.filter((c) => {
    const key = `${c.name.toLowerCase()}|${(c.brand ?? "").toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// Edit distance with swaps counted as one ("chikcen" -> "chicken")
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

// The closest everyday-food word, if exactly one is close enough (1 letter off, 2 for long words)
const VOCAB = new Map<string, string>(); // word or plural -> the staple word
for (const w of STAPLE_WORDS) {
  VOCAB.set(w, w);
  VOCAB.set(w.endsWith("y") ? `${w.slice(0, -1)}ies` : `${w}s`, w);
}
function closeWord(token: string): string | null {
  if (token.length < 4 || VOCAB.has(token)) return null;
  const limit = token.length >= 7 ? 2 : 1;
  let best: string | null = null;
  let bestD = limit + 1;
  let tie = false;
  for (const [w, base] of VOCAB) {
    if (Math.abs(w.length - token.length) > limit) continue;
    const dist = editDistance(token, w);
    if (dist < bestD) [best, bestD, tie] = [base, dist, false];
    else if (dist === bestD && base !== best) tie = true;
  }
  return best && !tie ? best : null;
}

// A misspelt everyday food ("chiken breast", "bananna"): only when the words as typed match no staple and no basic food,
// and the fixed words do match a staple. The person is asked to check the result.
async function fixSpelling(item: ParsedItem): Promise<ParsedItem | null> {
  if (findStaple(item.tokens, item.phrase)) return null;
  const typedWords = item.phrase.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const words = typedWords.length === item.tokens.length ? typedWords : item.tokens;
  const fixed = words.map((w, i) => closeWord(w) ?? item.tokens[i]);
  if (fixed.every((t, i) => t === item.tokens[i])) return null;
  if (!findStaple(fixed, fixed.join(" "))) return null;
  if ((await candidates(item.tokens, [])).some((c) => c.isGeneric)) return null;
  return { ...item, tokens: fixed, phrase: fixed.join(" ") };
}

export async function resolveFood(userId: string, typed: ParsedItem): Promise<Resolution> {
  const corrected = await fixSpelling(typed);
  const item = corrected ?? typed;
  const key = phraseKey(typed);

  // 1. What this person chose for the same words before
  const past = await prisma.aiFoodChoice.findUnique({ where: { userId_phraseKey: { userId, phraseKey: key } } });

  // 2. Their own foods
  const customs = await prisma.customFood.findMany({
    where: { userId, AND: item.tokens.map((t) => ({ name: { contains: t, mode: "insensitive" as const } })) },
    orderBy: { name: "asc" },
    take: 10,
  });
  const exactCustom = customs.find((c) => singularWords(c.name.toLowerCase()) === item.tokens.join(" "));
  const customAlts = customs.filter((c) => c.id !== exactCustom?.id).slice(0, 2).map((c) => ({ kind: "CUSTOM" as const, id: c.id }));

  // 3. Staple notes, else plain matching
  const staple = findStaple(item.tokens, item.phrase);
  const tokens = staple ? staple.find : item.tokens;
  const userState = item.states.flatMap((s) => STATE_QUERY[s] ?? []).slice(0, 1);
  const stateQuery = userState.length > 0 ? userState : staple?.deflt.slice(0, 1) ?? [];
  const exclude = (staple?.avoid ?? []).filter((w) => !item.states.includes(w) && !userState.includes(w)); // "fried rice" must not avoid "fried"

  const wantStates = item.states.length > 0 ? item.states : staple?.deflt.length ? [staple.deflt[0]] : [];
  const want = Array.from(new Set(wantStates.flatMap((s) => STATE_BOOST[s] ?? [s])));
  const ctx: Ctx = {
    tokens,
    want,
    wantRaw: item.states.includes("raw") || item.states.includes("fresh") || staple?.deflt[0] === "raw",
    prefer: staple?.prefer.map((p) => p.toLowerCase()) ?? [],
    cookedByDefault: item.states.length === 0 && !staple?.deflt.length,
  };

  let pool: Cand[] = [];
  const attempts: { tokens: string[]; exclude: string[]; loose: boolean }[] = [];
  const add = (t: string[], e: string[], loose: boolean) => attempts.push({ tokens: t, exclude: e, loose });
  if (item.states.length > 0) {
    // They said how it was made ("fried rice"): look for that exact kind first, in the staple and then in plain matching
    if (staple) add([...tokens, ...stateQuery], exclude, false);
    add([...item.tokens, ...userState], exclude, !!staple);
  } else if (stateQuery.length > 0) add([...tokens, ...stateQuery], exclude, false);
  add(tokens, exclude, false);
  for (const alt of staple?.alts ?? []) {
    if (stateQuery.length > 0) add([...alt, ...stateQuery], exclude, false);
    add(alt, exclude, false);
  }
  if (exclude.length > 0) add(tokens, [], false);
  if (staple) add(item.tokens, [], true);
  // Partial matches: drop words from the end, then from the start ("grabbed chicken wrap" -> "chicken wrap").
  // A word left on its own must be a real food word, and scraps like "m" from "i'm" are never searched alone.
  const usable = (t: string[]) => t.some((w) => w.length >= 3) && (t.length >= 2 || VOCAB.has(t[0]));
  for (let n = item.tokens.length - 1; n >= 1; n--) if (usable(item.tokens.slice(0, n)) || n >= 2) add(item.tokens.slice(0, n), [], true);
  for (let n = 1; n < item.tokens.length; n++) if (usable(item.tokens.slice(n))) add(item.tokens.slice(n), [], true);
  let usedBroad = false;
  let relaxed = false;
  for (const a of attempts) {
    pool = await candidates(a.tokens, a.exclude);
    if (pool.length > 0) {
      relaxed = a.loose && a.tokens.length < item.tokens.length;
      usedBroad = a.exclude.length === 0 && a.tokens.length === tokens.length && stateQuery.every((s) => !a.tokens.includes(s));
      break;
    }
  }
  const ranked = (list: Cand[]) => uniqueByName(list).sort((a, b) => scoreCandidate(b, ctx) - scoreCandidate(a, ctx));
  const top = ranked(pool);
  // Alternatives come from the wider list so "Change" shows the other kinds (brown, raw, fried ...)
  const broad = usedBroad ? top : ranked(await candidates(tokens, []));

  let chosen: Resolution["chosen"] = null;
  let reason: Reason | null = null;
  if (past && (past.foodId || past.customFoodId)) {
    chosen = past.foodId ? { kind: "FOOD", id: past.foodId } : { kind: "CUSTOM", id: past.customFoodId as string };
    reason = "history";
  } else if (exactCustom) {
    chosen = { kind: "CUSTOM", id: exactCustom.id };
    reason = "custom";
  } else if (top[0]) {
    chosen = { kind: "FOOD", id: top[0].id };
    reason = staple ? "staple" : "match";
  }
  const taken = new Set<string>(chosen ? [chosen.id] : []);
  const alternatives: Resolution["alternatives"] = [...customAlts.filter((c) => !taken.has(c.id))];
  for (const c of [...top.slice(0, 2), ...broad]) {
    if (alternatives.length >= 6) break;
    if (taken.has(c.id) || alternatives.some((a) => a.id === c.id)) continue;
    alternatives.push({ kind: "FOOD", id: c.id });
  }
  // Still few options (a strict staple search): add the wider family, e.g. every kind of bread
  if (alternatives.length < 4 && tokens[0] && tokens[0].length >= 3) {
    const family = { ...ctx, tokens: [tokens[0]], prefer: [] as string[] };
    const wide = uniqueByName(await candidates([tokens[0]], [])).sort((a, b) => scoreCandidate(b, family) - scoreCandidate(a, family));
    for (const c of wide) {
      if (alternatives.length >= 6) break;
      if (taken.has(c.id) || alternatives.some((a) => a.id === c.id)) continue;
      alternatives.push({ kind: "FOOD", id: c.id });
    }
  }
  return { reason, staple, chosen, alternatives, relaxed: relaxed || !!corrected };
}