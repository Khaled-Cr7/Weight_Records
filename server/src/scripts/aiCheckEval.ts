// npm run ai:check-eval -- --set clean|messy|holdout|holdout2|all [--rules] [--fails] [--limit N]
// Scores Log by text the way the app now runs it: the model reads the sentence and checks every food match.
// With --rules it scores the old path (rules reading and matching only) on the same sentences, for comparison.
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { parseSmart } from "../lib/ai/hybrid.js";
import { resolveFood, type Resolution } from "../lib/ai/ground.js";
import { resolveChecked } from "../lib/ai/pick.js";
import { logLlm } from "../lib/ai/llm.js";
import { resolveAmount } from "../lib/ai/amount.js";
import { findStaple } from "../lib/ai/staples.js";
import { HOLD2_CLEAN, HOLD2_MESSY, HOLD_CLEAN, HOLD_MESSY, MESSY, TESTSET, type Case } from "../lib/ai/testset.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const rulesOnly = process.argv.includes("--rules");
const showFails = process.argv.includes("--fails");
const which = arg("set") ?? "clean";
const limit = Number(arg("limit")) || Infinity;
const sets: Record<string, Case[]> = { clean: TESTSET, messy: MESSY, holdout: [...HOLD_CLEAN, ...HOLD_MESSY], holdout2: [...HOLD2_CLEAN, ...HOLD2_MESSY] };
const cases = (which === "all" ? Object.values(sets).flat() : sets[which] ?? []).slice(0, limit);
const userId = randomUUID(); // no history, no own foods

let foodChecked = 0, foodOk = 0, gramsChecked = 0, gramsOk = 0, flagged = 0, rejected = 0, ms = 0;
const fails: string[] = [];
for (const test of cases) {
  const started = Date.now();
  const smart = await parseSmart(test.text, rulesOnly ? { mode: "rules" } : { mode: "model", llm: logLlm() });
  const items = smart.parsed.items;
  const res: Resolution[] = [];
  const fits: (string | null)[] = [];
  for (const item of items) {
    const rules = await resolveFood(userId, item);
    if (rulesOnly || smart.via !== "model") {
      res.push(rules);
      fits.push(null);
      continue;
    }
    const r = await resolveChecked(userId, test.text, item, { rules, llm: logLlm(), siblings: items.filter((x) => x !== item).flatMap((x) => x.tokens) });
    res.push(r);
    fits.push(r.fit);
  }
  ms += Date.now() - started;
  const ids = res.flatMap((r) => (r.chosen?.kind === "FOOD" ? [r.chosen.id] : []));
  const foods = await prisma.food.findMany({ where: { id: { in: ids } }, include: { portions: { orderBy: { seq: "asc" } } } });
  const byId = new Map(foods.map((f) => [f.id, f]));
  const chosen = res.map((r) => (r.chosen?.kind === "FOOD" ? byId.get(r.chosen.id) : undefined));
  fits.forEach((f) => {
    if (f === "close") flagged++;
    if (f === "none") rejected++;
  });
  const used = new Set<number>();
  for (const want of test.items) {
    if (!want.food) continue;
    foodChecked++;
    const re = new RegExp(want.food, "i");
    // The reading may split a sentence a little differently: take the first unused item whose food fits
    const k = chosen.findIndex((f, i) => !used.has(i) && f && re.test(f.name));
    if (k < 0) {
      fails.push(`FOOD  "${test.text}" (${want.phrase}): wanted /${want.food}/, got ${chosen.map((f, i) => `"${f?.name ?? "nothing"}"${fits[i] ? `[${fits[i]}]` : ""}`).join(", ") || "no items"}`);
      continue;
    }
    used.add(k);
    foodOk++;
    const f = chosen[k]!;
    const got = items[k];
    if (want.grams !== undefined) {
      gramsChecked++;
      const amount = resolveAmount(got.quantity, got.unit, f.portions.map((p) => ({ label: p.label, grams: Number(p.grams) })), findStaple(got.tokens, got.phrase), f.name);
      if (Math.abs(amount.grams - want.grams) <= want.grams * 0.25) gramsOk++;
      else fails.push(`GRAMS "${test.text}" (${want.phrase}): expected about ${want.grams} g, got ${amount.grams} g for "${f.name}" (read ${got.quantity} ${got.unit})`);
    }
  }
  process.stdout.write(".");
}
const pct = (a: number, b: number) => (b === 0 ? "n/a" : `${((a / b) * 100).toFixed(1)}%`);
console.log(`\n\nLog by text, ${rulesOnly ? "rules only" : `model ${logLlm().model} reads and checks`}, set: ${which} (${cases.length} sentences)`);
console.log(`Right food chosen:            ${foodOk}/${foodChecked}  ${pct(foodOk, foodChecked)}`);
console.log(`Grams within 25% of expected: ${gramsOk}/${gramsChecked}  ${pct(gramsOk, gramsChecked)}`);
if (!rulesOnly) console.log(`Marked "closest match":       ${flagged}   Rejected (no match): ${rejected}`);
console.log(`Average time per sentence:    ${Math.round(ms / Math.max(1, cases.length))} ms`);
if (showFails && fails.length) console.log(`\nMisses (${fails.length}):\n${fails.map((f) => `  ${f}`).join("\n")}`);
await prisma.$disconnect();
