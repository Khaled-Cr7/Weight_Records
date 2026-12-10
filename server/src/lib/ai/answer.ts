// Answers a question about the person's food. Numbers come from their diary and the food database;
// the sentences are fixed templates, so the language model can never change a number (it only helps to understand odd wording).
import { llmIntent } from "./llm.js";
import { markModelDown, modelUsable, parserMode, parseSmart } from "./hybrid.js";
import { resolveFood, type Resolution } from "./ground.js";
import { amountLabel, buildEntry, loadCustoms, loadFoods } from "./entry.js";
import { addDays, dayText, entriesFor, goalFor, loggedDays, MEALS, parseDay, sumEntries, type DayEntry, type Macros, type Meal, type Nutrient } from "./diary.js";
import { suggestMeals, type Suggestion } from "./suggest.js";
import { noPrefs, understand, type Intent, type Understood } from "./understand.js";

export type AnswerRow = { label: string; value: string; sub?: string };
export type FoodLine = { raw: string; matched: boolean; name: string | null; amountText: string | null; nutrients: Macros | null; estimated: boolean; assumed: boolean; food: unknown; log: unknown };
export type Answer = {
  intent: Intent;
  via: "rules" | "model";
  date: string;
  meal: Meal | null;
  text: string;
  rows: AnswerRow[];
  note: string | null;
  foods?: FoodLine[];
  suggestions?: Suggestion[];
  follow: string[];
};

const fmt = (x: number) => Math.round(x).toLocaleString("en-US");
const fmt1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString("en-US");
const NAME: Record<Nutrient, { word: string; unit: string }> = {
  kcal: { word: "calories", unit: "kcal" },
  protein: { word: "protein", unit: "g" },
  carbs: { word: "carbs", unit: "g" },
  fat: { word: "fat", unit: "g" },
  fiber: { word: "fiber", unit: "g" },
  sugar: { word: "sugar", unit: "g" },
  sodiumMg: { word: "sodium", unit: "mg" },
};
const val = (n: Nutrient, x: number) => `${fmt(x)} ${NAME[n].unit}`;
// "438 kcal" for calories, "23 g of protein" for the rest
const amountOf = (n: Nutrient, x: number) => (n === "kcal" ? val(n, x) : `${val(n, x)} of ${NAME[n].word}`);
const goalWord = (n: Nutrient) => (n === "kcal" ? "calorie" : NAME[n].word);
const MEAL_WORD: Record<Meal, string> = { BREAKFAST: "breakfast", LUNCH: "lunch", DINNER: "dinner", SNACKS: "snacks" };
const GOAL_KEYS: ("kcal" | "protein" | "carbs" | "fat")[] = ["kcal", "protein", "carbs", "fat"];
const isGoal = (n: Nutrient | null): n is "kcal" | "protein" | "carbs" | "fat" => n !== null && (GOAL_KEYS as Nutrient[]).includes(n);

const HELP_EXAMPLES = ["How many calories have I eaten today?", "How much protein do I have left?", "How many calories are in 2 eggs and a cup of rice?", "Can I eat a slice of pizza?", "What should I have for dinner?", "Suggest a high protein snack"];
const FOLLOW: Record<Intent, string[]> = {
  total: ["How much do I have left?", "What should I eat next?"],
  remaining: ["What should I eat next?", "Suggest a high protein snack"],
  goal: ["How much do I have left?"],
  history: ["How many calories have I eaten today?"],
  top: ["What did I eat today?"],
  food_info: ["How much do I have left?"],
  fits: ["What should I eat next?"],
  suggest: ["How much do I have left?"],
  help: HELP_EXAMPLES.slice(0, 3),
  unknown: HELP_EXAMPLES.slice(0, 3),
};

// ---- Understanding: rules first, the model only when the rules found nothing ----

async function understandWithModel(question: string): Promise<Understood> {
  const u = understand(question);
  if (u.intent !== "unknown" || parserMode() === "rules" || !modelUsable()) return u;
  try {
    const { result } = await llmIntent(question);
    if (result.intent === "unknown") return u;
    return {
      ...u,
      intent: result.intent,
      nutrient: result.nutrient === "none" ? u.nutrient : result.nutrient,
      range: result.day === "week" ? "week" : "day",
      dayOffset: result.day === "yesterday" ? -1 : 0,
      meal: result.meal === "none" ? u.meal : result.meal,
      food: result.food.trim() || null,
      prefs: { ...noPrefs(), ...u.prefs, exclude: Array.from(new Set([...u.prefs.exclude, ...result.exclude])), highProtein: u.prefs.highProtein || result.highProtein },
      via: "model",
    };
  } catch {
    markModelDown();
    return u;
  }
}

// ---- Looking foods up ----

export async function lookupFoods(userId: string, text: string): Promise<FoodLine[]> {
  const smart = await parseSmart(text);
  const items = smart.parsed.items.slice(0, 8);
  const resolutions: Resolution[] = [];
  for (const item of items) resolutions.push(await resolveFood(userId, item));
  const foodIds = resolutions.flatMap((r) => (r.chosen?.kind === "FOOD" ? [r.chosen.id] : []));
  const customIds = resolutions.flatMap((r) => (r.chosen?.kind === "CUSTOM" ? [r.chosen.id] : []));
  const [foods, customs] = await Promise.all([loadFoods(foodIds), loadCustoms(userId, customIds)]);
  return items.map((item, i): FoodLine => {
    const r = resolutions[i];
    const food = r.chosen?.kind === "FOOD" ? foods.get(r.chosen.id) ?? null : null;
    const custom = r.chosen?.kind === "CUSTOM" ? customs.get(r.chosen.id) ?? null : null;
    if (!food && !custom) return { raw: item.phrase, matched: false, name: null, amountText: null, nutrients: null, estimated: false, assumed: false, food: null, log: null };
    const e = buildEntry(food, custom, item);
    const amountText = amountLabel(e.amount);
    return { raw: item.phrase, matched: true, name: e.food.name, amountText, nutrients: e.nutrients, estimated: e.amount.estimated || r.relaxed, assumed: e.amount.assumedQuantity, food: e.food, log: e.log };
  });
}

const sumMacros = (xs: Macros[]): Macros => ({ kcal: xs.reduce((a, x) => a + x.kcal, 0), protein: xs.reduce((a, x) => a + x.protein, 0), carbs: xs.reduce((a, x) => a + x.carbs, 0), fat: xs.reduce((a, x) => a + x.fat, 0) });
const macroText = (m: Macros) => `${fmt(m.kcal)} kcal, ${fmt1(m.protein)} g protein, ${fmt1(m.carbs)} g carbs, ${fmt1(m.fat)} g fat`;

const foodRows = (lines: FoodLine[]): AnswerRow[] =>
  lines.map((l) => (l.matched && l.nutrients ? { label: l.name as string, value: `${fmt(l.nutrients.kcal)} kcal`, sub: `${l.amountText} · ${fmt1(l.nutrients.protein)} g protein · ${fmt1(l.nutrients.carbs)} g carbs · ${fmt1(l.nutrients.fat)} g fat` } : { label: l.raw, value: "not found", sub: "Try the search instead" }));

function foodNotes(lines: FoodLine[]): string | null {
  const notes: string[] = [];
  if (lines.some((l) => l.matched && l.assumed)) notes.push("You gave no amount, so I used one serving. Add an amount, for example \"2 cups\", for a closer answer.");
  else if (lines.some((l) => l.estimated)) notes.push("Some amounts are estimates. Please check them.");
  if (lines.some((l) => !l.matched)) notes.push(`I could not find ${lines.filter((l) => !l.matched).map((l) => `"${l.raw}"`).join(", ")} in the food database.`);
  return notes.join(" ") || null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const kcalRange = (s: Suggestion[]) => {
  const lo = Math.round(Math.min(...s.map((x) => x.nutrients.kcal)) / 10) * 10;
  const hi = Math.round(Math.max(...s.map((x) => x.nutrients.kcal)) / 10) * 10;
  return lo === hi ? `about ${fmt(lo)} kcal` : `between ${fmt(lo)} and ${fmt(hi)} kcal`;
};

// ---- The answer ----

export async function answerQuestion(userId: string, question: string, opts: { today: string; meal?: Meal | null }): Promise<Answer> {
  const u = await understandWithModel(question);
  const base = parseDay(opts.today) ?? parseDay(dayText(new Date())) as Date;
  const picked = u.date ? parseDay(u.date) : null;
  const date = picked ?? addDays(base, u.dayOffset);
  const isToday = dayText(date) === dayText(base);
  const when = u.range === "week" ? "in the last 7 days" : isToday ? "today" : dayText(date) === dayText(addDays(base, -1)) ? "yesterday" : `on ${dayText(date)}`;
  const mealPart = u.meal ? ` for ${MEAL_WORD[u.meal]}` : "";
  const have = isToday ? "You've had" : "You had";
  const make = (intent: Intent, text: string, extra: Partial<Answer> = {}): Answer => ({ intent, via: u.via, date: dayText(date), meal: u.meal, text, rows: [], note: null, follow: FOLLOW[intent], ...extra });

  switch (u.intent) {
    case "help":
      return make("help", "I can answer questions about your food diary and the food database. For example:", { rows: HELP_EXAMPLES.map((q) => ({ label: q, value: "" })) });

    case "total": {
      const goal = await goalFor(userId);
      const from = u.range === "week" ? addDays(date, -6) : date;
      const entries = await entriesFor(userId, from, date, u.meal);
      if (entries.length === 0) return make("total", `Nothing is logged ${when}${mealPart}${isToday && u.range === "day" ? " yet" : ""}.`);
      const t = sumEntries(entries);
      if (u.range === "week") {
        const days = Math.max(1, await loggedDays(userId, from, date, u.meal));
        const n = u.nutrient ?? "kcal";
        const avg = t[n] / days;
        const pct = isGoal(n) && !u.meal ? ` That is ${Math.round((avg / goal[n]) * 100)}% of your daily ${goalWord(n)} goal.` : "";
        return make("total", `Over the last 7 days${mealPart} (${days} ${days === 1 ? "day" : "days"} logged) you averaged ${amountOf(n, avg)} per logged day, ${val(n, t[n])} in total.${pct}`, {
          rows: [{ label: "Average per logged day", value: val(n, avg) }, { label: "Total", value: val(n, t[n]) }, { label: "Days logged", value: String(days) }],
        });
      }
      if (u.nutrient) {
        const n = u.nutrient;
        const pct = isGoal(n) && !u.meal ? ` That is ${Math.round((t[n] / goal[n]) * 100)}% of your ${val(n, goal[n])} goal.` : "";
        return make("total", `${have} ${amountOf(n, t[n])} ${when}${mealPart}.${pct}`, {
          rows: [{ label: NAME[n].word, value: val(n, t[n]), sub: isGoal(n) && !u.meal ? `goal ${val(n, goal[n])}` : undefined }],
        });
      }
      const rows = GOAL_KEYS.map((n) => ({ label: NAME[n].word, value: val(n, t[n]), sub: u.meal ? undefined : `goal ${val(n, goal[n])}` }));
      const pct = u.meal ? "" : ` That is ${Math.round((t.kcal / goal.kcal) * 100)}% of your calorie goal.`;
      return make("total", `${have} ${fmt(t.kcal)} kcal ${when}${mealPart}: ${fmt1(t.protein)} g protein, ${fmt1(t.carbs)} g carbs and ${fmt1(t.fat)} g fat.${pct}`, { rows });
    }

    case "remaining": {
      const goal = await goalFor(userId);
      const t = sumEntries(await entriesFor(userId, date, date, null));
      const left = (n: "kcal" | "protein" | "carbs" | "fat") => goal[n] - t[n];
      const part = (n: "kcal" | "protein" | "carbs" | "fat") => (left(n) >= 0 ? `${val(n, left(n))} ${n === "kcal" ? "" : NAME[n].word} left`.replace("  ", " ") : `${val(n, -left(n))} over on ${NAME[n].word}`);
      const rows = GOAL_KEYS.map((n) => ({ label: NAME[n].word, value: left(n) >= 0 ? `${val(n, left(n))} left` : `${val(n, -left(n))} over`, sub: `eaten ${val(n, t[n])} of ${val(n, goal[n])}` }));
      const day = isToday ? "today" : when;
      const gk = isGoal(u.nutrient) ? u.nutrient : null;
      if (gk) {
        const n = gk;
        return make("remaining", left(n) >= 0 ? `You have ${amountOf(n, left(n))} left ${day} (eaten ${val(n, t[n])} of your ${val(n, goal[n])} goal).` : `You are ${val(n, -left(n))} over your ${goalWord(n)} goal ${day} (eaten ${val(n, t[n])} of ${val(n, goal[n])}).`, { rows: rows.filter((r) => r.label === NAME[n].word) });
      }
      return make("remaining", `Left ${day}: ${GOAL_KEYS.map((n) => part(n)).join(", ")}.`, { rows, note: goal.isDefault ? "You have not set a goal yet, so this uses the default 2,000 kcal." : null });
    }

    case "goal": {
      const goal = await goalFor(userId);
      const rows = GOAL_KEYS.map((n) => ({ label: NAME[n].word, value: val(n, goal[n]) }));
      const gk = isGoal(u.nutrient) ? u.nutrient : null;
      if (gk) return make("goal", `Your daily ${goalWord(gk)} goal is ${val(gk, goal[gk])}.`, { rows: rows.filter((r) => r.label === NAME[gk].word), note: goal.isDefault ? "This is the default. You have not set your own goal yet." : null });
      return make("goal", `Your daily goal is ${fmt(goal.kcal)} kcal, ${fmt(goal.protein)} g protein, ${fmt(goal.carbs)} g carbs and ${fmt(goal.fat)} g fat.`, { rows, note: goal.isDefault ? "This is the default. You have not set your own goal yet." : null });
    }

    case "history": {
      const from = u.range === "week" ? addDays(date, -6) : date;
      const entries = await entriesFor(userId, from, date, u.meal);
      if (entries.length === 0) return make("history", `Nothing is logged ${when}${mealPart}.`);
      const t = sumEntries(entries);
      const rows = entries.slice(0, 30).map((e) => ({ label: e.name.length > 60 ? `${e.name.slice(0, 57)}...` : e.name, value: `${fmt(e.kcal)} kcal`, sub: `${MEAL_WORD[e.meal]}${e.grams ? ` · ${Math.round(e.grams)} g` : ""} · ${fmt1(e.protein)} g protein` }));
      return make("history", `You logged ${entries.length} ${entries.length === 1 ? "food" : "foods"} ${when}${mealPart}, ${fmt(t.kcal)} kcal in total.`, { rows, note: entries.length > 30 ? "Showing the first 30." : null });
    }

    case "top": {
      const n: Nutrient = u.nutrient ?? "kcal";
      const from = u.range === "week" ? addDays(date, -6) : date;
      const entries = await entriesFor(userId, from, date, u.meal);
      if (entries.length === 0) return make("top", `Nothing is logged ${when}${mealPart}.`);
      const sorted = [...entries].sort((a, b) => (b[n as keyof DayEntry] as number) - (a[n as keyof DayEntry] as number)).slice(0, 3);
      const top = sorted[0];
      return make("top", `Your biggest item ${when}${mealPart} for ${NAME[n].word} was ${top.name} (${val(n, top[n as keyof DayEntry] as number)}).`, {
        rows: sorted.map((e) => ({ label: e.name.length > 60 ? `${e.name.slice(0, 57)}...` : e.name, value: val(n, e[n as keyof DayEntry] as number), sub: MEAL_WORD[e.meal] })),
      });
    }

    case "food_info": {
      if (!u.food) return make("food_info", "Which food? For example: \"How many calories are in 2 eggs?\"");
      const lines = await lookupFoods(userId, u.food);
      const found = lines.filter((l) => l.matched && l.nutrients);
      if (found.length === 0) return make("food_info", `I could not find "${u.food}" in the food database.`, { foods: lines, note: "Try the search instead." });
      const total = sumMacros(found.map((l) => l.nutrients as Macros));
      const key = isGoal(u.nutrient) ? u.nutrient : null;
      const head = key ? `${u.food}: ${key === "kcal" ? val(key, total[key]) : `${val(key, total[key])} ${NAME[key].word}`}.` : `${u.food}: ${macroText(total)}.`;
      const extra = u.nutrient && !isGoal(u.nutrient) ? " I can show calories, protein, carbs and fat for foods." : "";
      return make("food_info", `${head}${extra}`, { rows: [...foodRows(lines), ...(found.length > 1 ? [{ label: "Total", value: `${fmt(total.kcal)} kcal`, sub: `${fmt1(total.protein)} g protein · ${fmt1(total.carbs)} g carbs · ${fmt1(total.fat)} g fat` }] : [])], foods: lines, note: foodNotes(lines) });
    }

    case "fits": {
      if (!u.food) return make("fits", "Which food? For example: \"Can I eat a slice of pizza?\"");
      const lines = await lookupFoods(userId, u.food);
      const found = lines.filter((l) => l.matched && l.nutrients);
      if (found.length === 0) return make("fits", `I could not find "${u.food}" in the food database.`, { foods: lines, note: "Try the search instead." });
      const total = sumMacros(found.map((l) => l.nutrients as Macros));
      const goal = await goalFor(userId);
      const eaten = sumEntries(await entriesFor(userId, base, base, null));
      const after = { kcal: goal.kcal - eaten.kcal - total.kcal, protein: goal.protein - eaten.protein - total.protein, carbs: goal.carbs - eaten.carbs - total.carbs, fat: goal.fat - eaten.fat - total.fat };
      const over = (["kcal", "carbs", "fat"] as const).filter((n) => after[n] < 0);
      const what = u.food;
      let text: string;
      if (over.length === 0) text = `Yes, that fits. ${cap(what)} is ${fmt(total.kcal)} kcal, so you would still have ${fmt(after.kcal)} kcal left today${after.protein > 0 ? ` and ${fmt(after.protein)} g of protein to go` : ""}.`;
      else {
        text = `That would put you over: ${over.map((n) => `${val(n, -after[n])} over your ${NAME[n].word} goal`).join(" and ")}. ${cap(what)} is ${macroText(total)}.`;
        const halfOk = goal.kcal - eaten.kcal - total.kcal / 2 >= 0 && goal.carbs - eaten.carbs - total.carbs / 2 >= 0 && goal.fat - eaten.fat - total.fat / 2 >= 0;
        if (halfOk) text += ` Half of it (${fmt(total.kcal / 2)} kcal) would fit.`;
      }
      const rows: AnswerRow[] = [
        ...foodRows(lines),
        ...GOAL_KEYS.map((n) => ({ label: `${NAME[n].word} after eating`, value: after[n] >= 0 ? `${val(n, after[n])} left` : `${val(n, -after[n])} over` })),
      ];
      return make("fits", text, { rows, foods: lines, note: foodNotes(lines) });
    }

    case "suggest": {
      const goal = await goalFor(userId);
      const entries = await entriesFor(userId, base, base, null);
      // Without a named meal: the one the app sent (from the time of day), else the meal after the last one logged
      const order: Meal[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACKS"];
      const lastLogged = Math.max(-1, ...entries.map((e) => order.indexOf(e.meal)));
      const meal: Meal = u.meal ?? opts.meal ?? order[Math.min(3, lastLogged + 1)];
      const result = await suggestMeals({ userId, today: base, meal, goal, eaten: sumEntries(entries), entries, prefs: u.prefs });
      const left = result.remaining.kcal <= 0 ? "no calories left today" : `${fmt(result.remaining.kcal)} kcal and ${fmt(Math.max(0, result.remaining.protein))} g protein left today`;
      const text = result.suggestions.length === 0 ? `I could not find a good ${MEAL_WORD[meal]} idea${u.prefs.exclude.length ? " with those food limits" : ""}.` : `Here ${result.suggestions.length === 1 ? "is an idea" : `are ${result.suggestions.length} ideas`} for ${MEAL_WORD[meal]}, ${kcalRange(result.suggestions)}. You have ${left}.`;
      return make("suggest", text, { meal, suggestions: result.suggestions, note: result.note });
    }

    default:
      return make("unknown", "I can only answer questions about your food diary and the food database, so I can't help with that one. Try one of these:", { rows: HELP_EXAMPLES.map((q) => ({ label: q, value: "" })) });
  }
}

export { MEALS };