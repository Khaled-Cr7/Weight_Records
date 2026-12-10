// npm run ai:bench -- --models qwen2.5:0.5b,qwen2.5:1.5b,qwen2.5:3b
// Reads every test sentence with: rules only, each model alone, and rules + model together (the app's default).
// Options: --set clean|messy|all (default all)   --set holdout (the unseen sentences for the report)   --limit 20 (first N sentences of each set)   --json results.json
//          --fails (list every sentence the rules + model combination got wrong)   --flagged (ask the model only where the rules are unsure: much faster)
import { writeFileSync } from "node:fs";
import { parseText, type ParsedText } from "../lib/ai/parseText.js";
import { mergeModelWithRules, uncertainty } from "../lib/ai/hybrid.js";
import { llmParse, llmStatus } from "../lib/ai/llm.js";
import { scoreParse } from "../lib/ai/score.js";
import { HOLD2_CLEAN, HOLD2_MESSY, HOLD_CLEAN, HOLD_MESSY, MESSY, TESTSET, type Case } from "../lib/ai/testset.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const models = (arg("models") ?? process.env.OLLAMA_MODEL ?? "qwen2.5:1.5b").split(",").map((m) => m.trim()).filter(Boolean);
const which = arg("set") ?? "all";
const limit = Number(arg("limit")) || Infinity;
const showFails = process.argv.includes("--fails");
const flaggedOnly = process.argv.includes("--flagged");
const show = (items: { quantity: number | null; unit: string | null; tokens: string[]; states: string[] }[]) =>
  items.map((i) => `${i.quantity ?? "-"}${i.unit ?? ""}:[${i.tokens.join(" ")}]${i.states.length ? `{${i.states}}` : ""}`).join(" | ") || "(nothing)";
const sets: { name: string; cases: Case[] }[] = [];
if (which === "all" || which === "clean") sets.push({ name: "clean", cases: TESTSET.slice(0, limit) });
if (which === "all" || which === "messy") sets.push({ name: "messy", cases: MESSY.slice(0, limit) });
if (which === "holdout2") {
  sets.push({ name: "second unseen clean", cases: HOLD2_CLEAN.slice(0, limit) });
  sets.push({ name: "second unseen messy", cases: HOLD2_MESSY.slice(0, limit) });
}
if (which === "holdout") {
  sets.push({ name: "unseen clean", cases: HOLD_CLEAN.slice(0, limit) });
  sets.push({ name: "unseen messy", cases: HOLD_MESSY.slice(0, limit) });
}

type Tally = { sentences: number; ok: number; items: number; phraseOk: number; amountOk: number };
const tally = (): Tally => ({ sentences: 0, ok: 0, items: 0, phraseOk: 0, amountOk: 0 });
const add = (t: Tally, s: ReturnType<typeof scoreParse>) => {
  t.sentences++;
  if (s.ok) t.ok++;
  t.items += s.items;
  t.phraseOk += s.phraseOk;
  t.amountOk += s.amountOk;
};
const pct = (a: number, b: number) => (b === 0 ? "  n/a" : `${((a / b) * 100).toFixed(1).padStart(5)}%`);
const row = (label: string, t: Tally) => `  ${label.padEnd(26)} sentences ${pct(t.ok, t.sentences)} (${t.ok}/${t.sentences})   food words ${pct(t.phraseOk, t.items)}   amounts ${pct(t.amountOk, t.items)}`;

const report: Record<string, unknown> = { date: new Date().toISOString(), results: [] };

for (const set of sets) {
  console.log(`\n=== ${set.name} sentences (${set.cases.length}) ===`);
  const rules = tally();
  const parsedRules = new Map<Case, ParsedText>();
  for (const test of set.cases) {
    const parsed = parseText(test.text);
    parsedRules.set(test, parsed);
    add(rules, scoreParse(test, parsed));
  }
  console.log(row("rules only", rules));
  const entry: Record<string, unknown> = { set: set.name, rules };

  for (const model of models) {
    const status = await llmStatus({ model });
    if (!status.reachable) {
      console.log(`  ${model}: model server not reachable. Start Ollama first.`);
      continue;
    }
    if (!status.installed) {
      console.log(`  ${model}: not installed. Run: ollama pull ${model}`);
      continue;
    }
    // The first call loads the model into memory; time it separately
    const warm = await llmParse("1 egg", { model, timeoutMs: 180000 }).then((r) => r.ms).catch(() => null);
    const alone = tally();
    const hybrid = tally();
    const times: number[] = [];
    let failures = 0;
    let modelCalls = 0;
    const misses: string[] = [];
    for (const test of set.cases) {
      const rulesParsed = parsedRules.get(test) as ParsedText;
      const needModel = uncertainty(test.text, rulesParsed).length > 0;
      let modelParsed: ParsedText | null = null;
      if (flaggedOnly && !needModel) {
        const rulesScore = scoreParse(test, rulesParsed);
        add(hybrid, rulesScore);
        if (!rulesScore.ok) misses.push(`  MISS (rules, model not asked) "${test.text}"\n       wanted ${test.items.map((w) => `${w.qty ?? "-"}${w.unit ?? ""}:[${w.phrase}]`).join(" | ")}\n       rules  ${show(rulesParsed.items)}`);
        continue;
      }
      try {
        const r = await llmParse(test.text, { model, timeoutMs: 120000 });
        modelParsed = r.parsed;
        times.push(r.ms);
      } catch {
        failures++;
      }
      add(alone, scoreParse(test, modelParsed ?? { meal: null, items: [] }));
      // Hybrid = rules, unless the rules were unsure and the model gave an answer
      if (needModel) modelCalls++;
      const hybridParsed = needModel && modelParsed && modelParsed.items.length > 0 ? mergeModelWithRules(test.text, rulesParsed, modelParsed) : rulesParsed;
      const hybridScore = scoreParse(test, hybridParsed);
      add(hybrid, hybridScore);
      if (!hybridScore.ok) {
        const want = test.items.map((w) => `${w.qty ?? "-"}${w.unit ?? ""}:[${w.phrase}]`).join(" | ");
        misses.push(`  MISS ${needModel ? "(model asked)" : "(rules)"} "${test.text}"\n       wanted ${want}${test.meal ? ` meal ${test.meal}` : ""}\n       rules  ${show(rulesParsed.items)}\n       model  ${modelParsed ? `${show(modelParsed.items)}${modelParsed.meal ? ` meal ${modelParsed.meal}` : ""}` : "(failed)"}`);
      }
    }
    times.sort((a, b) => a - b);
    const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0;
    const p95 = times.length ? times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] : 0;
    console.log(row(`${model} alone`, alone));
    console.log(row(`rules + ${model}`, hybrid));
    console.log(`  ${" ".repeat(26)} model asked on ${modelCalls}/${set.cases.length} sentences; speed avg ${avg} ms, slowest 5% ${p95} ms; load ${warm ?? "?"} ms; failed answers ${failures}`);
    if (showFails && misses.length > 0) console.log(`\n  Misses for rules + ${model}:\n${misses.join("\n")}\n`);
    entry[model] = { alone, hybrid, modelCalls, avgMs: avg, p95Ms: p95, loadMs: warm, failures };
  }
  (report.results as unknown[]).push(entry);
}
const out = arg("json");
if (out) {
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`\nSaved ${out}`);
}