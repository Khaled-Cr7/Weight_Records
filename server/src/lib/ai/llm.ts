// Talks to a small language model running in Ollama (https://ollama.com), on this machine or any server.
// The model only reads the sentence and returns food words, amounts and units. It never supplies calories or grams.
import { z } from "zod";
import { ALL_UNITS, itemFromModel, type Meal, type ParsedItem, type ParsedText, type Unit } from "./parseText.js";

export type LlmConfig = { url: string; model: string; timeoutMs: number };

export const llmConfig = (override: Partial<LlmConfig> = {}): LlmConfig => ({
  url: (override.url ?? process.env.OLLAMA_URL ?? "http://localhost:11434").replace(/\/+$/, ""),
  model: override.model ?? process.env.OLLAMA_MODEL ?? "qwen2.5:1.5b",
  timeoutMs: override.timeoutMs ?? (Number(process.env.AI_LLM_TIMEOUT_MS) || 25000),
});

export class LlmError extends Error {}

const MEALS = ["BREAKFAST", "LUNCH", "DINNER", "SNACKS", "none"] as const;
const UNIT_ENUM = [...ALL_UNITS, "none"] as const;

// The model is forced to answer in exactly this shape (Ollama turns it into a grammar)
const FORMAT = {
  type: "object",
  properties: {
    meal: { type: "string", enum: [...MEALS] },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          food: { type: "string" },
          quantity: { type: "number" },
          unit: { type: "string", enum: [...UNIT_ENUM] },
        },
        required: ["food", "quantity", "unit"],
      },
    },
  },
  required: ["meal", "items"],
};

const answerSchema = z.object({
  meal: z.enum(MEALS),
  items: z.array(z.object({ food: z.string().min(1).max(120), quantity: z.number().min(0).max(10000), unit: z.enum(UNIT_ENUM) })).max(20),
});

const SYSTEM = `You read a person's description of what they ate and list each food. Answer with JSON only.
For every food:
- food: the food name only, singular, without amounts. Keep how it was cooked (fried, boiled, raw, grilled, scrambled) and its kind (brown, whole wheat, skim) in the name.
- quantity: the number eaten. Use 0 if no amount was said. "a" or "an" is 1, "a couple" is 2, "half" is 0.5, "a bit of" or "some" is 0.
- unit: one of ${ALL_UNITS.join(", ")}. Use count for a plain number of items ("3 eggs"). Use none when quantity is 0.
Skip anything the person did NOT eat ("no sugar", "without toast"). Never invent foods.
meal: BREAKFAST, LUNCH, DINNER or SNACKS only if the person said it, otherwise none.`;

// A few worked examples teach a small model the exact style
const EXAMPLES: [string, unknown][] = [
  ["3 eggs and a cup of rice for breakfast", { meal: "BREAKFAST", items: [{ food: "egg", quantity: 3, unit: "count" }, { food: "rice", quantity: 1, unit: "cup" }] }],
  ["coffee with no sugar", { meal: "none", items: [{ food: "coffee", quantity: 0, unit: "none" }] }],
  ["a couple of fried eggs on toast and some orange juice", { meal: "none", items: [{ food: "fried egg", quantity: 2, unit: "count" }, { food: "toast", quantity: 0, unit: "none" }, { food: "orange juice", quantity: 0, unit: "none" }] }],
  ["leftover pizza, about 2 slices", { meal: "none", items: [{ food: "pizza", quantity: 2, unit: "slice" }] }],
  ["dinner: steak 200g with fries and a bit of salad", { meal: "DINNER", items: [{ food: "steak", quantity: 200, unit: "g" }, { food: "fries", quantity: 0, unit: "none" }, { food: "salad", quantity: 0, unit: "none" }] }],
];

const MESSAGES = [
  { role: "system", content: SYSTEM },
  ...EXAMPLES.flatMap(([user, answer]) => [
    { role: "user", content: user },
    { role: "assistant", content: JSON.stringify(answer) },
  ]),
];

export type LlmResult = { parsed: ParsedText; raw: string; ms: number };

export async function llmParse(text: string, override: Partial<LlmConfig> = {}): Promise<LlmResult> {
  const cfg = llmConfig(override);
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  let content: string;
  try {
    const res = await fetch(`${cfg.url}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        format: FORMAT,
        keep_alive: "30m",
        options: { temperature: 0, num_ctx: 2048, num_predict: 400 },
        messages: [...MESSAGES, { role: "user", content: text }],
      }),
    });
    if (!res.ok) throw new LlmError(`Model server answered ${res.status}${res.status === 404 ? ` (is "${cfg.model}" installed?)` : ""}`);
    const body = (await res.json()) as { message?: { content?: string } };
    content = body.message?.content ?? "";
  } catch (e) {
    if (e instanceof LlmError) throw e;
    throw new LlmError((e as Error).name === "AbortError" ? `Model took longer than ${cfg.timeoutMs} ms` : `Model server not reachable (${(e as Error).message})`);
  } finally {
    clearTimeout(timer);
  }

  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new LlmError("Model did not return JSON");
  }
  const checked = answerSchema.safeParse(json);
  if (!checked.success) throw new LlmError("Model answer had the wrong shape");

  const items: ParsedItem[] = [];
  for (const it of checked.data.items) {
    const quantity = it.quantity > 0 ? it.quantity : null;
    const unit: Unit | null = it.unit === "none" ? null : (it.unit as Unit);
    const item = itemFromModel(it.food, quantity, unit);
    if (item) items.push(item);
  }
  const meal: Meal | null = checked.data.meal === "none" ? null : checked.data.meal;
  return { parsed: { meal, items }, raw: content, ms: Date.now() - started };
}

// Is the model server up, and is the chosen model installed?
export async function llmStatus(override: Partial<LlmConfig> = {}): Promise<{ reachable: boolean; installed: boolean; model: string }> {
  const cfg = llmConfig(override);
  try {
    const res = await fetch(`${cfg.url}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return { reachable: false, installed: false, model: cfg.model };
    const body = (await res.json()) as { models?: { name?: string }[] };
    const names = (body.models ?? []).map((m) => m.name ?? "");
    const installed = names.some((n) => n === cfg.model || n === `${cfg.model}:latest` || n.split(":")[0] === cfg.model);
    return { reachable: true, installed, model: cfg.model };
  } catch {
    return { reachable: false, installed: false, model: cfg.model };
  }
}