// npm run ai:eval            -> scores the text parser and the food matching against src/lib/ai/testset.ts
// npm run ai:eval -- --fails -> also prints every line that missed
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { parseText } from "../lib/ai/parseText.js";
import { resolveFood } from "../lib/ai/ground.js";
import { resolveAmount } from "../lib/ai/amount.js";
import { findStaple } from "../lib/ai/staples.js";
import { TESTSET } from "../lib/ai/testset.js";

const showFails = process.argv.includes("--fails");
const userId = randomUUID(); // a person with no history, so only the rules are tested

let sentences = 0, sentenceOk = 0, items = 0, itemsFound = 0;
let phraseOk = 0, amountOk = 0, foodChecked = 0, foodTop1 = 0, foodTop3 = 0, gramsChecked = 0, gramsOk = 0, mealChecked = 0, mealOk = 0;
const fails: string[] = [];

for (const test of TESTSET) {
  sentences++;
  const parsed = parseText(test.text);
  let ok = parsed.items.length === test.items.length;
  if (test.meal) {
    mealChecked++;
    if (parsed.meal === test.meal) mealOk++;
    else {
      ok = false;
      fails.push(`MEAL    "${test.text}": expected ${test.meal}, got ${parsed.meal}`);
    }
  }
  for (let k = 0; k < test.items.length; k++) {
    const want = test.items[k];
    const got = parsed.items[k];
    items++;
    if (!got) {
      ok = false;
      fails.push(`PARSE   "${test.text}": item ${k + 1} (${want.phrase}) was not found`);
      continue;
    }
    itemsFound++;
    const phraseGood = got.tokens.join(" ") === want.phrase;
    const amountGood = got.quantity === want.qty && got.unit === want.unit;
    if (phraseGood) phraseOk++;
    else fails.push(`PHRASE  "${test.text}": expected "${want.phrase}", got "${got.tokens.join(" ")}"`);
    if (amountGood) amountOk++;
    else fails.push(`AMOUNT  "${test.text}" (${want.phrase}): expected ${want.qty} ${want.unit}, got ${got.quantity} ${got.unit}`);
    if (!phraseGood || !amountGood) ok = false;

    if (want.food) {
      foodChecked++;
      const res = await resolveFood(userId, got);
      const ids = [res.chosen, ...res.alternatives].filter((x) => x && x.kind === "FOOD").map((x) => (x as { id: string }).id);
      const foods = ids.length ? await prisma.food.findMany({ where: { id: { in: ids } }, include: { portions: { orderBy: { seq: "asc" } } } }) : [];
      const byId = new Map(foods.map((f) => [f.id, f]));
      const names = ids.map((id) => byId.get(id)?.name ?? "");
      const re = new RegExp(want.food, "i");
      const first = res.chosen?.kind === "FOOD" ? byId.get(res.chosen.id)?.name : undefined;
      if (first && re.test(first)) foodTop1++;
      else {
        ok = false;
        fails.push(`FOOD    "${test.text}" (${want.phrase}): wanted /${want.food}/, chose "${first ?? "nothing"}"; others: ${names.slice(1, 4).join(" | ")}`);
      }
      if ((first ? names.filter((n) => n !== first) : names).slice(0, 2).concat(first ? [first] : []).some((n) => re.test(n))) foodTop3++;
      const chosen = res.chosen ? byId.get(res.chosen.id) : undefined;
      if (want.grams !== undefined && chosen) {
        gramsChecked++;
        const amount = resolveAmount(got.quantity, got.unit, chosen.portions.map((p) => ({ label: p.label, grams: Number(p.grams) })), findStaple(got.tokens, got.phrase), chosen.name);
        if (Math.abs(amount.grams - want.grams) <= want.grams * 0.25) gramsOk++;
        else fails.push(`GRAMS   "${test.text}" (${want.phrase}): expected about ${want.grams} g, got ${amount.grams} g (${amount.basis}) for "${chosen.name}"`);
      }
    }
  }
  if (ok) sentenceOk++;
}

const pct = (a: number, b: number) => (b === 0 ? "n/a" : `${((a / b) * 100).toFixed(1)}%`);
console.log("\nAI logging check (rules only, no model)");
console.log("---------------------------------------");
console.log(`Sentences fully right:       ${sentenceOk}/${sentences}  ${pct(sentenceOk, sentences)}`);
console.log(`Items found:                 ${itemsFound}/${items}  ${pct(itemsFound, items)}`);
console.log(`Food words read right:       ${phraseOk}/${items}  ${pct(phraseOk, items)}`);
console.log(`Amount + unit read right:    ${amountOk}/${items}  ${pct(amountOk, items)}`);
console.log(`Meal read right:             ${mealOk}/${mealChecked}  ${pct(mealOk, mealChecked)}`);
console.log(`Right food is #1:            ${foodTop1}/${foodChecked}  ${pct(foodTop1, foodChecked)}`);
console.log(`Right food in top 3:         ${foodTop3}/${foodChecked}  ${pct(foodTop3, foodChecked)}`);
console.log(`Grams within 25% of expected: ${gramsOk}/${gramsChecked}  ${pct(gramsOk, gramsChecked)}`);
if (fails.length === 0) console.log("\nNo misses.");
else if (showFails) console.log(`\nMisses (${fails.length}):\n${fails.map((f) => `  ${f}`).join("\n")}`);
else console.log(`\n${fails.length} misses. Run "npm run ai:eval -- --fails" to list them.`);
await prisma.$disconnect();