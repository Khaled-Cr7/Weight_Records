// Checks how well questions are understood (rules only, no database): npm run ai:ask-eval [-- --set holdout]
import { ASKHOLD, ASKHOLD2, ASKSET, scoreAsk } from "../lib/ai/askset.js";
import { understand } from "../lib/ai/understand.js";

const which = process.argv.includes("holdout2") ? "holdout2" : process.argv.includes("holdout") ? "holdout" : "tuned";
const holdout = which !== "tuned";
const set = which === "holdout2" ? ASKHOLD2 : holdout ? ASKHOLD : ASKSET;
let ok = 0;
let intentOk = 0;
const misses: string[] = [];
for (const t of set) {
  const u = understand(t.q);
  const bad = scoreAsk(t, u);
  if (u.intent === t.intent) intentOk++;
  if (bad.length === 0) ok++;
  else misses.push(`  "${t.q}"\n      ${bad.join("; ")}`);
}
console.log(`\nQuestion understanding (rules only, ${holdout ? "unseen questions" : "tuned questions"})\n-----------------------------------`);
console.log(`Questions fully right:  ${ok}/${set.length}  ${((ok / set.length) * 100).toFixed(1)}%`);
console.log(`Kind of question right: ${intentOk}/${set.length}  ${((intentOk / set.length) * 100).toFixed(1)}%`);
console.log(misses.length ? `\nMisses:\n${misses.join("\n")}` : "\nNo misses.");