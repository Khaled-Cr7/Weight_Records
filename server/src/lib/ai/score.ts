// Checks how well a parsed sentence matches what a careful reader expects (used by ai:eval and ai:bench)
import type { ParsedText } from "./parseText.js";
import type { Case } from "./testset.js";

export type ParseScore = { ok: boolean; items: number; phraseOk: number; amountOk: number; mealChecked: boolean; mealOk: boolean };

export function scoreParse(test: Case, parsed: ParsedText): ParseScore {
  let phraseOk = 0;
  let amountOk = 0;
  test.items.forEach((want, k) => {
    const got = parsed.items[k];
    if (!got) return;
    if (got.tokens.join(" ") === want.phrase) phraseOk++;
    if (got.quantity === want.qty && got.unit === want.unit) amountOk++;
  });
  const mealChecked = test.meal !== undefined;
  const mealOk = !mealChecked || parsed.meal === test.meal;
  const ok = parsed.items.length === test.items.length && phraseOk === test.items.length && amountOk === test.items.length && mealOk;
  return { ok, items: test.items.length, phraseOk, amountOk, mealChecked, mealOk };
}