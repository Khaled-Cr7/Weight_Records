// Compares ways of reading questions: rules only, model only, rules + model.
// Usage (Ollama running):  npm run ai:ask-bench -- --models qwen2.5:1.5b [--set holdout] [--fails]
import { ASKHOLD, ASKHOLD2, ASKSET, scoreAsk } from "../lib/ai/askset.js";
import { llmIntent } from "../lib/ai/llm.js";
import { applyModelIntent, understand } from "../lib/ai/understand.js";

const arg = (name: string) => {
  const k = process.argv.indexOf(`--${name}`);
  return k >= 0 ? process.argv[k + 1] : undefined;
};
const models = (arg("models") ?? process.env.OLLAMA_MODEL ?? "qwen2.5:1.5b").split(",");
const which = arg("set") ?? "tuned";
const holdout = which !== "tuned";
const showFails = process.argv.includes("--fails");
const set = which === "holdout2" ? ASKHOLD2 : holdout ? ASKHOLD : ASKSET;
const pct = (a: number, b: number) => (b === 0 ? "n/a" : `${((a / b) * 100).toFixed(1)}%`);

console.log(`\n=== questions (${set.length}, ${holdout ? "unseen" : "tuned"}) ===`);
let rulesOk = 0;
let rulesIntent = 0;
for (const t of set) {
  const u = understand(t.q);
  if (scoreAsk(t, u).length === 0) rulesOk++;
  if (u.intent === t.intent) rulesIntent++;
}
console.log(`  rules only                 fully right ${pct(rulesOk, set.length)} (${rulesOk}/${set.length})   kind of question ${pct(rulesIntent, set.length)}`);

for (const model of models) {
  let modelOk = 0;
  let modelIntent = 0;
  let hybridOk = 0;
  let hybridIntent = 0;
  let asked = 0;
  let failed = 0;
  const times: number[] = [];
  const misses: string[] = [];
  for (const t of set) {
    const rules = understand(t.q);
    let viaModel = null as ReturnType<typeof applyModelIntent> | null;
    try {
      const r = await llmIntent(t.q, { model });
      times.push(r.ms);
      viaModel = applyModelIntent(rules, r.result, t.q);
    } catch {
      failed++;
    }
    if (viaModel) {
      if (scoreAsk(t, viaModel).length === 0) modelOk++;
      if (viaModel.intent === t.intent) modelIntent++;
    }
    // The real app: ask the model only when the rules found nothing
    const needModel = rules.intent === "unknown";
    if (needModel) asked++;
    const hybrid = needModel && viaModel && viaModel.intent !== "unknown" ? viaModel : rules;
    const bad = scoreAsk(t, hybrid);
    if (bad.length === 0) hybridOk++;
    else misses.push(`  MISS ${needModel ? "(model asked)" : "(rules)"} "${t.q}"\n       ${bad.join("; ")}`);
    if (hybrid.intent === t.intent) hybridIntent++;
  }
  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0;
  console.log(`  ${model} alone`.padEnd(29) + ` fully right ${pct(modelOk, set.length)} (${modelOk}/${set.length})   kind of question ${pct(modelIntent, set.length)}   avg ${avg} ms   failed ${failed}`);
  console.log(`  rules + ${model}`.padEnd(29) + ` fully right ${pct(hybridOk, set.length)} (${hybridOk}/${set.length})   kind of question ${pct(hybridIntent, set.length)}   model asked on ${asked}/${set.length}`);
  if (showFails && misses.length) console.log(`\n  Misses for rules + ${model}:\n${misses.join("\n")}\n`);
}