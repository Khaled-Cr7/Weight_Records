// Checks how well questions are understood (rules only, no database): npm run ai:ask-eval [-- --fails]
import { ASKSET } from "../lib/ai/askset.js";
import { understand } from "../lib/ai/understand.js";

const showFails = process.argv.includes("--fails");
let ok = 0;
let intentOk = 0;
const misses: string[] = [];
for (const t of ASKSET) {
  const u = understand(t.q);
  const bad: string[] = [];
  if (u.intent !== t.intent) bad.push(`intent ${u.intent} (wanted ${t.intent})`);
  else intentOk++;
  if (t.nutrient !== undefined && u.nutrient !== t.nutrient) bad.push(`nutrient ${u.nutrient} (wanted ${t.nutrient})`);
  if (t.offset !== undefined && u.dayOffset !== t.offset) bad.push(`day ${u.dayOffset} (wanted ${t.offset})`);
  if (t.range && u.range !== t.range) bad.push(`range ${u.range} (wanted ${t.range})`);
  if (t.meal !== undefined && u.meal !== t.meal) bad.push(`meal ${u.meal} (wanted ${t.meal})`);
  if (t.food !== undefined && u.food !== t.food) bad.push(`food "${u.food}" (wanted "${t.food}")`);
  if (t.exclude && [...t.exclude].sort().join() !== [...u.prefs.exclude].sort().join()) bad.push(`exclude ${u.prefs.exclude} (wanted ${t.exclude})`);
  if (t.highProtein && !u.prefs.highProtein) bad.push("high protein not seen");
  if (bad.length === 0) ok++;
  else misses.push(`  "${t.q}"\n      ${bad.join("; ")}`);
}
console.log(`\nQuestion understanding (rules only)\n-----------------------------------`);
console.log(`Questions fully right:  ${ok}/${ASKSET.length}  ${((ok / ASKSET.length) * 100).toFixed(1)}%`);
console.log(`Kind of question right: ${intentOk}/${ASKSET.length}  ${((intentOk / ASKSET.length) * 100).toFixed(1)}%`);
if (misses.length) console.log(`\nMisses:\n${misses.join("\n")}`);
else console.log("\nNo misses.");
if (showFails === false && misses.length) console.log("");