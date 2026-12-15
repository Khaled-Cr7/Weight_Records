// npm run ai:pick -- --model qwen2.5:3b --file sentences.txt   (or sentences as arguments)
// Shows every step of the model-checked matching: what the model read, the rows it was shown, and what it chose.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parseSmart } from "../lib/ai/hybrid.js";
import { resolveFood } from "../lib/ai/ground.js";
import { gather, judge } from "../lib/ai/pick.js";
import { prisma } from "../lib/prisma.js";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const model = arg("model") ?? process.env.OLLAMA_MODEL ?? "qwen2.5:3b";
const judgeModel = arg("judge") ?? model;
const file = arg("file");
const quiet = process.argv.includes("--quiet");
const sentences = file ? readFileSync(file, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : process.argv.slice(2).filter((a) => !a.startsWith("--") && a !== model && a !== judgeModel);
const userId = randomUUID();

for (const text of sentences) {
  const t0 = Date.now();
  const smart = await parseSmart(text, { mode: "model", llm: { model, timeoutMs: 180000 } });
  console.log(`\n>>> ${text}   [read ${smart.ms} ms via ${smart.via}${smart.modelError ? `, ${smart.modelError}` : ""}]`);
  for (const item of smart.parsed.items) {
    const rules = await resolveFood(userId, item);
    const rows = await gather(userId, item, rules, 8, text, smart.parsed.items.filter((x) => x !== item).flatMap((x) => x.tokens));
    const label = `"${item.said ?? item.phrase}"${item.brand ? ` @${item.brand}` : ""}${item.plain ? ` ~${item.plain}` : ""} q=${item.quantity ?? "-"} ${item.unit ?? ""}`;
    if (rows.length === 0) {
      console.log(`  - ${label}: no rows`);
      continue;
    }
    try {
      const v = await judge(text, item, rows, { model: judgeModel, timeoutMs: 180000 });
      const pick = v.pick ? rows[v.pick - 1] : null;
      console.log(`  - ${label} -> ${v.fit.toUpperCase()} ${pick ? `${pick.name}${pick.brand ? ` [${pick.brand}]` : ""} (${Math.round(pick.kcal)}/100g)` : "(none)"}  [first ${v.first}, ${v.calls} calls] ${v.ms} ms`);
    } catch (e) {
      console.log(`  - ${label}: judge failed ${(e as Error).message}`);
    }
    if (!quiet) rows.forEach((r, i) => console.log(`        ${i + 1}. ${r.fromRules ? "*" : " "}${r.name}${r.brand ? ` [${r.brand}]` : ""} ${Math.round(r.kcal)} (${r.score.toFixed(0)})`));
  }
  console.log(`  total ${Date.now() - t0} ms`);
}
await prisma.$disconnect();
