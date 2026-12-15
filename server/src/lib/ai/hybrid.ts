// Reads a sentence with plain rules first, and asks the language model only when the rules look unsure.
import { amountAfter, parseText, UNIT_WORDS, type ParsedItem, type ParsedText } from "./parseText.js";
import { llmParse, type LlmConfig } from "./llm.js";
import { findStaple } from "./staples.js";

export type ParserMode = "rules" | "hybrid" | "model";

export const parserMode = (): ParserMode => {
  const m = (process.env.AI_PARSER ?? "hybrid").toLowerCase();
  return m === "rules" || m === "model" ? m : "hybrid";
};

// Words that usually mean the sentence is more than "amount + food" ("on toast", "no sugar", "a bit of", "over easy" ...)
const TRICKY = new Set([
  "on", "topped", "stuffed", "filled", "from", "in", "for", "plus", "then", "after", "before", "like", "bit", "little", "couple", "few",
  "leftover", "leftovers", "left", "over", "instead", "without", "except", "no", "not", "didn't", "easy", "side",
  "usual", "think", "maybe", "about", "around", "roughly", "approximately", "mostly", "only", "just", "drank",
]);

// Why the rules may have misread this sentence (empty list = trust the rules)
export function uncertainty(text: string, parsed: ParsedText): string[] {
  const reasons: string[] = [];
  if (parsed.items.length === 0) reasons.push("no foods found");
  if (text.length > 140) reasons.push("long sentence");
  for (const item of parsed.items) {
    if (item.tokens.length >= 5) reasons.push(`long food phrase "${item.phrase}"`);
    if (item.tokens.some((t) => /\d/.test(t)) && !/\d\s*%/.test(text)) reasons.push(`number left in "${item.phrase}"`);
    const hint = item.tokens.find((t) => TRICKY.has(t));
    if (hint) reasons.push(`"${hint}" in "${item.phrase}"`);
  }
  // Words in the sentence that the rules dropped (a hint word outside any food phrase also counts)
  const words = text.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  const hint = words.find((w) => ["no", "without", "except", "instead", "didn't", "not", "bit", "little", "topped"].includes(w));
  if (hint && !reasons.some((r) => r.includes(`"${hint}"`))) reasons.push(`"${hint}" in the sentence`);
  return Array.from(new Set(reasons));
}

// After a failure, stop calling the model for a minute so every request does not wait for a timeout
let downUntil = 0;
const COOL_DOWN_MS = 60_000;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordForms = (t: string) => (t.endsWith("y") ? `(?:${esc(t)}|${esc(t.slice(0, -1))}ies)` : `${esc(t)}(?:s|es)?`);

// Where do these food words sit in the sentence? Looks only after `from`.
function locate(lower: string, tokens: string[], from: number): { start: number; end: number } | null {
  let pos = from;
  let start = -1;
  for (const t of tokens) {
    const m = new RegExp(`(?<![a-z])${wordForms(t)}(?![a-z])`).exec(lower.slice(pos));
    if (!m) return null;
    if (start < 0) start = pos + m.index;
    pos += m.index + m[0].length;
  }
  return { start, end: pos };
}

// The model picks the foods and splits the sentence; the plain rules read the amounts next to each food.
// Small models drop units ("3 pieces" -> 3) and invent amounts ("a spoonful" -> 0.5 tbsp), the rules do not.
export function mergeModelWithRules(text: string, rules: ParsedText, model: ParsedText): ParsedText {
  const lower = text.toLowerCase();
  const found = model.items.map(() => null as { start: number; end: number } | null);
  let from = 0;
  model.items.forEach((item, k) => {
    const at = locate(lower, item.tokens, from);
    found[k] = at;
    if (at) from = at.end;
  });
  const items: ParsedItem[] = [];
  const noAmount = new Set<ParsedItem>(); // items with no amount in their own words
  model.items.forEach((item, k) => {
    const at = found[k];
    if (!at) {
      items.push(item); // cannot find it in the sentence, keep what the model said
      return;
    }
    let windowStart = 0;
    for (let j = k - 1; j >= 0; j--) {
      if (found[j]) {
        windowStart = found[j]!.end;
        break;
      }
    }
    if (/(?:^|[\s,;])(?:no|without|not|skipped|skip|except|minus)\s+(?:\w+\s+)?$/.test(lower.slice(windowStart, at.start))) return; // "no toast"
    // A brand typed in the sentence belongs only to the food named in the same part of it ("kfc burger", "burger from kfc"):
    // in "powdered milk, 20g of hersheys caramel syrup" Hershey's is the syrup's brand, not the milk's.
    // A brand the model knows from the dish name alone ("mcchicken" is McDonald's) is kept.
    if (item.brand) {
      const next = found.slice(k + 1).find(Boolean);
      const after = lower.slice(at.end, next ? next.start : lower.length);
      const cut = after.search(/[,;.]|\b(?:and|with|plus|then)\b/);
      const around = (lower.slice(windowStart, at.end) + (cut >= 0 ? after.slice(0, cut) : after)).replace(/[^a-z0-9]/g, "");
      const words = item.brand.toLowerCase().replace(/'s\b/g, "s").split(/[^a-z0-9]+/).filter((w) => w.length > 1);
      const typed = words.some((w) => lower.replace(/[^a-z0-9]/g, "").includes(w));
      if (words.length && typed && !words.some((w) => around.includes(w))) item = { ...item, brand: "" };
    }
    // The model sometimes drops the word that makes it a different everyday food ("powdered milk" -> milk, "scrambled eggs" -> eggs): take it back from their words
    const before = lower.slice(Math.max(windowStart, at.start - 20), at.start).split(/[^a-z]+/).filter(Boolean).at(-1);
    if (before && findStaple([before, ...item.tokens], `${before} ${item.phrase}`) && findStaple([before, ...item.tokens], `${before} ${item.phrase}`) !== findStaple(item.tokens, item.phrase)) {
      item = { ...item, tokens: [before, ...item.tokens], phrase: `${before} ${item.phrase}` };
    }
    // A name that holds an amount word ("quarter pounder", "7 up") must not give its amount: read the words before it with a stand-in food
    const amountInName = /(?:^|\s)(?:quarter|half|third|one|two|three|\d+)(?:\s|$)/.test(item.tokens.join(" "));
    const near = parseText(amountInName ? `${lower.slice(windowStart, at.start)} apple` : lower.slice(windowStart, at.end)).items.at(-1);
    let quantity = near?.quantity ?? null;
    let unit = near?.unit ?? null;
    if (quantity === null) {
      const after = amountAfter(lower.slice(at.end));
      if (after) {
        quantity = after.quantity;
        unit = after.unit;
      }
    }
    // The model keeps its amount only when it names a real unit that the sentence also uses and the rules did not read it
    const seen = `${lower.slice(windowStart, at.end)} ${lower.slice(at.end, at.end + 30)}`.split(/[^a-z]+/).some((w) => UNIT_WORDS[w] === item.unit);
    if (item.quantity !== null && item.unit && item.unit !== "count" && seen && unit !== item.unit) {
      items.push(item);
      return;
    }
    // If the rules could not read an amount but the model did and the sentence really contains that number, believe the model
    if (quantity === null && item.quantity !== null && new RegExp(`(?<![\\d.])${item.quantity}(?![\\d.])`).test(lower.slice(windowStart, at.end))) {
      items.push(item);
      return;
    }
    // Still nothing: the rules may have read it in their own way ("eggs x3")
    const ownAmount = quantity !== null;
    if (quantity === null) {
      const same = rules.items.find((r) => r.tokens.join(" ") === item.tokens.join(" ") && r.quantity !== null);
      if (same) {
        quantity = same.quantity;
        unit = same.unit;
      }
    }
    // "You said": the person's own words for this food, from the end of the previous food to the end of this one
    const own = text
      .slice(windowStart, at.end)
      .replace(/^[\s,;.:!-]*(?:(?:and|with|plus|then|also|&|i|i'm|im|just|had|have|ate|eaten|got|grabbed|drank|like|honestly|so|ok|okay|bro|lol|for|breakfast|lunch|dinner|snack|was|were|today|this|morning|last|night)\b[\s,:;.-]*)*/i, "")
      .trim();
    const out = { ...item, raw: own.length >= 2 && own.length <= 80 ? own : item.raw, quantity, unit: quantity === null ? null : unit ?? "count" };
    if (!ownAmount) noAmount.add(out);
    items.push(out);
  });
  // The same food named twice ("i drank coffee ... and 2 teaspoons of coffee") is one food: a mention with no amount of its own
  // is dropped when the food is also named with an amount
  const key = (it: ParsedItem) => it.tokens.join(" ");
  for (let i = items.length - 1; i >= 0; i--) {
    if (!noAmount.has(items[i])) continue;
    if (items.some((o, j) => j !== i && key(o) === key(items[i]) && !noAmount.has(o))) items.splice(i, 1);
  }
  // The model sometimes drops a kind or cooking word the rules kept ("skim milk" -> milk, "a scrambled egg" -> egg): put it back
  for (let k = 0; k < items.length; k++) {
    const item = items[k];
    const rule = rules.items.find((r) => item.tokens.every((t) => r.tokens.includes(t)));
    if (!rule) continue;
    const extra = rule.tokens.length - item.tokens.length;
    const tokens = extra >= 1 && findStaple(rule.tokens, rule.phrase) ? rule.tokens : item.tokens;
    // Cooking words only from the same food ("grilled chicken salad" split in two: "grilled" belongs to the chicken)
    const states = extra === 0 || tokens !== item.tokens ? Array.from(new Set([...item.states, ...rule.states])) : item.states;
    if (states.length === item.states.length && tokens === item.tokens) continue;
    const said = tokens === item.tokens ? item.said : rule.phrase;
    // Words the model filed as a brand that are really part of the food ("whole wheat") are not a brand
    const brand = tokens !== item.tokens && item.brand && item.brand.toLowerCase().split(/[^a-z0-9]+/).every((w) => !w || tokens.includes(w)) ? "" : item.brand;
    items[k] = { ...item, brand, tokens, states, phrase: tokens === item.tokens ? item.phrase : rule.phrase, said: said && states.length > item.states.length && !states.every((st) => said.includes(st)) ? `${states.join(" ")} ${said}` : said };
  }
  // A long sentence can make the model skip a food the rules found ("...toast with peanut butter and a coffee, then..."):
  // add the rules' everyday foods (hand-checked staples only, so chatter is never added) that no model item covers
  for (const r of rules.items) {
    if (!findStaple(r.tokens, r.phrase)) continue;
    const stem = (t: string) => t.replace(/(ies|es|s)$/, "");
    const covered = items.some((m) => r.tokens.some((t) => m.tokens.some((u) => stem(u) === stem(t))));
    if (!covered) items.push(r);
  }
  // A meal is only believed when the sentence names one
  const mealWords = lower.replace(/\b(?:no|without|skipped|skip|not)\s+\w+/g, " ");
  const meal = rules.meal ?? (/\b(breakfast|brunch|lunch|dinner|supper|snack)/.test(mealWords) ? model.meal : null);
  return { meal, items };
}

export type SmartResult = { parsed: ParsedText; via: "rules" | "model"; ms: number; reasons: string[]; modelError?: string };

export async function parseSmart(text: string, opts: { mode?: ParserMode; llm?: Partial<LlmConfig> } = {}): Promise<SmartResult> {
  const mode = opts.mode ?? parserMode();
  const started = Date.now();
  const rules = parseText(text);
  const reasons = mode === "rules" ? [] : mode === "model" ? ["model only"] : uncertainty(text, rules);
  if (mode === "rules" || reasons.length === 0) return { parsed: rules, via: "rules", ms: Date.now() - started, reasons };
  if (Date.now() < downUntil) return { parsed: rules, via: "rules", ms: Date.now() - started, reasons, modelError: "model paused after an earlier failure" };
  try {
    const result = await llmParse(text, opts.llm);
    if (result.parsed.items.length === 0 && rules.items.length > 0) {
      return { parsed: rules, via: "rules", ms: Date.now() - started, reasons, modelError: "model found no foods" };
    }
    const merged = mergeModelWithRules(text, rules, result.parsed);
    if (merged.items.length === 0 && rules.items.length > 0) return { parsed: rules, via: "rules", ms: Date.now() - started, reasons, modelError: "model found no foods" };
    return { parsed: merged, via: "model", ms: Date.now() - started, reasons };
  } catch (e) {
    downUntil = Date.now() + COOL_DOWN_MS;
    return { parsed: rules, via: "rules", ms: Date.now() - started, reasons, modelError: (e as Error).message };
  }
}

// Shared with the question reader so one failure pauses every model call
export const modelUsable = () => Date.now() >= downUntil;
export const markModelDown = () => {
  downUntil = Date.now() + COOL_DOWN_MS;
};

export const resetModelBreaker = () => {
  downUntil = 0;
};