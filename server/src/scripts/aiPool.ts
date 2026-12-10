// Shows which real food each suggestion ingredient was matched to: npm run ai:pool
import { loadPool, poolDefs } from "../lib/ai/suggest.js";
import { prisma } from "../lib/prisma.js";

const pool = await loadPool(true);
const byPhrase = new Map(pool.map((p) => [`${p.label}|${p.phrase}`, p]));
let missing = 0;
let relaxed = 0;
console.log("\nSuggestion pool: what each line was matched to\n----------------------------------------------");
for (const d of poolDefs()) {
  const p = byPhrase.get(`${d.label}|${d.phrase}`);
  if (!p) {
    missing++;
    console.log(`  MISSING  ${d.label}  <- "${d.phrase}"`);
    continue;
  }
  if (p.relaxed) relaxed++;
  const one = (p.variants.find((v) => v.scale === 1) ?? p.variants[0]).entry;
  console.log(`  ${p.relaxed ? "CHECK  " : "ok     "} ${d.label.padEnd(20)} "${d.phrase}" -> ${p.food.name}  [${p.food.source}]  ${Math.round(one.amount.grams)} g = ${one.nutrients.kcal} kcal, ${one.nutrients.protein} g protein${one.amount.estimated ? "  (estimated amount)" : ""}`);
}
console.log(`\n${pool.length} of ${poolDefs().length} found, ${missing} missing, ${relaxed} to check.`);
await prisma.$disconnect();