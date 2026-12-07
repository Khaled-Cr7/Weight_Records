// npm run ai:staples -> shows, for every line of the staples list, which food in YOUR database it picks.
// Lines marked "!!" found nothing; lines whose food looks wrong need their words changed in src/lib/ai/staples.ts.
import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { parseText } from "../lib/ai/parseText.js";
import { resolveFood } from "../lib/ai/ground.js";
import { STAPLES } from "../lib/ai/staples.js";

const userId = randomUUID();
let missing = 0;
for (const staple of STAPLES) {
  const typed = staple.keys[0];
  const item = parseText(typed).items[0];
  if (!item) continue;
  const res = await resolveFood(userId, item);
  const food = res.chosen ? await prisma.food.findUnique({ where: { id: res.chosen.id }, include: { portions: { orderBy: { seq: "asc" } } } }) : null;
  if (!food) {
    missing++;
    console.log(`!! ${typed.padEnd(22)} -> nothing found`);
    continue;
  }
  const portions = food.portions.slice(0, 3).map((p) => `${p.label} = ${Number(p.grams)}g`).join("; ") || "no household measures";
  console.log(`${typed.padEnd(25)} -> ${food.name}  [${food.source.replace("USDA_", "")}]  ${Number(food.kcal)} kcal/100g  (${portions})`);
}
console.log(`\n${STAPLES.length} lines checked, ${missing} found nothing.`);
await prisma.$disconnect();