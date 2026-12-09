// Reads a sentence with plain rules first, and asks the language model only when the rules look unsure.
import { parseText, type ParsedText } from "./parseText.js";
import { llmParse, type LlmConfig } from "./llm.js";

export type ParserMode = "rules" | "hybrid" | "model";

export const parserMode = (): ParserMode => {
  const m = (process.env.AI_PARSER ?? "hybrid").toLowerCase();
  return m === "rules" || m === "model" ? m : "hybrid";
};

// Words that usually mean the sentence is more than "amount + food" ("on toast", "no sugar", "a bit of", "over easy" ...)
const TRICKY = new Set([
  "on", "topped", "stuffed", "filled", "from", "in", "for", "plus", "then", "after", "before", "like", "bit", "little", "couple", "few",
  "big", "huge", "tiny", "leftover", "leftovers", "left", "over", "instead", "without", "except", "no", "not", "didn't", "easy", "side",
  "usual", "think", "maybe", "about", "around", "roughly", "approximately", "mostly", "only", "just", "of", "spoonful", "tall", "small", "large",
  "bowl", "glass", "cup", "plate", "handful", "slice", "piece", "bottle", "can", "gram", "ate", "had", "drank",
]);

// Why the rules may have misread this sentence (empty list = trust the rules)
export function uncertainty(text: string, parsed: ParsedText): string[] {
  const reasons: string[] = [];
  if (parsed.items.length === 0) reasons.push("no foods found");
  if (text.length > 140) reasons.push("long sentence");
  for (const item of parsed.items) {
    if (item.tokens.length >= 5) reasons.push(`long food phrase "${item.phrase}"`);
    if (item.tokens.some((t) => /\d/.test(t))) reasons.push(`number left in "${item.phrase}"`);
    const hint = item.tokens.find((t) => TRICKY.has(t));
    if (hint) reasons.push(`"${hint}" in "${item.phrase}"`);
  }
  // Words in the sentence that the rules dropped (a hint word outside any food phrase also counts)
  const words = text.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  const hint = words.find((w) => ["no", "without", "except", "instead", "didn't", "not", "bit", "little", "couple", "topped", "leftover", "leftovers"].includes(w));
  if (hint && !reasons.some((r) => r.includes(`"${hint}"`))) reasons.push(`"${hint}" in the sentence`);
  return Array.from(new Set(reasons));
}

// After a failure, stop calling the model for a minute so every request does not wait for a timeout
let downUntil = 0;
const COOL_DOWN_MS = 60_000;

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
    // The rules read "for lunch" reliably, keep it if the model missed it
    const meal = result.parsed.meal ?? rules.meal;
    return { parsed: { meal, items: result.parsed.items }, via: "model", ms: Date.now() - started, reasons };
  } catch (e) {
    downUntil = Date.now() + COOL_DOWN_MS;
    return { parsed: rules, via: "rules", ms: Date.now() - started, reasons, modelError: (e as Error).message };
  }
}

export const resetModelBreaker = () => {
  downUntil = 0;
};