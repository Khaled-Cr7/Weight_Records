// Questions with the reading a careful person would give them (used by ai:ask-eval)
import type { Intent, Understood } from "./understand.js";
import type { Nutrient, Meal } from "./diary.js";

export type AskCase = { q: string; intent: Intent; nutrient?: Nutrient | null; offset?: number; range?: "day" | "week"; meal?: Meal | null; food?: string; exclude?: string[]; highProtein?: boolean };

const a = (q: string, intent: Intent, rest: Partial<Omit<AskCase, "q" | "intent">> = {}): AskCase => ({ q, intent, ...rest });

export const ASKSET: AskCase[] = [
  // totals
  a("How many calories did I eat today?", "total", { nutrient: "kcal" }),
  a("how much protein have i had so far", "total", { nutrient: "protein" }),
  a("what's my protein intake today", "total", { nutrient: "protein" }),
  a("how many carbs did I eat yesterday", "total", { nutrient: "carbs", offset: -1 }),
  a("my calories this week", "total", { nutrient: "kcal", range: "week" }),
  a("what is my average protein per day this week", "total", { nutrient: "protein", range: "week" }),
  a("how many calories did I have for breakfast", "total", { nutrient: "kcal", meal: "BREAKFAST" }),
  a("how am I doing today", "total", { nutrient: null }),
  a("did I hit my protein goal", "total", { nutrient: "protein" }),
  a("total fat I ate for dinner yesterday", "total", { nutrient: "fat", meal: "DINNER", offset: -1 }),
  a("how much sugar have I had today", "total", { nutrient: "sugar" }),
  // remaining
  a("how many calories do I have left", "remaining", { nutrient: "kcal" }),
  a("how much protein do I still need today", "remaining", { nutrient: "protein" }),
  a("what's left for today", "remaining", { nutrient: null }),
  a("remaining macros", "remaining", { nutrient: null }),
  a("how many carbs can I still eat", "remaining", { nutrient: "carbs" }),
  a("how much more protein to reach my goal", "remaining", { nutrient: "protein" }),
  // goal
  a("what is my calorie goal", "goal", { nutrient: "kcal" }),
  a("what are my daily goals", "goal"),
  a("my protein target", "goal", { nutrient: "protein" }),
  // history
  a("what did I eat today", "history"),
  a("what did I have for lunch yesterday", "history", { meal: "LUNCH", offset: -1 }),
  a("show me my meals", "history"),
  // top
  a("which food had the most calories today", "top", { nutrient: "kcal" }),
  a("what was my highest protein meal", "top", { nutrient: "protein" }),
  a("biggest item I ate yesterday", "top", { offset: -1 }),
  // food info
  a("how many calories in a banana", "food_info", { nutrient: "kcal", food: "a banana" }),
  a("calories in 3 eggs", "food_info", { nutrient: "kcal", food: "3 eggs" }),
  a("how much protein is in 200g chicken breast", "food_info", { nutrient: "protein", food: "200g chicken breast" }),
  a("how many carbs does a cup of rice have", "food_info", { nutrient: "carbs", food: "a cup of rice" }),
  a("nutrition of 2 slices of bread", "food_info", { food: "2 slices of bread" }),
  a("what's in a cheeseburger", "food_info", { food: "a cheeseburger" }),
  a("macros for oatmeal and a banana", "food_info", { food: "oatmeal and a banana" }),
  // fits
  a("can I eat a slice of pizza", "fits", { food: "a slice of pizza" }),
  a("can i still have 2 cookies today", "fits", { food: "2 cookies" }),
  a("would a burger and fries fit my macros", "fits", { food: "a burger and fries" }),
  a("should I eat a cup of ice cream tonight", "fits", { food: "a cup of ice cream" }),
  a("got room for a donut", "fits", { food: "a donut" }),
  a("how much room do I have for dinner", "remaining"),
  // suggest
  a("what should I eat for dinner", "suggest", { meal: "DINNER" }),
  a("suggest a high protein snack", "suggest", { meal: "SNACKS", highProtein: true }),
  a("I'm hungry, what can I have", "suggest"),
  a("give me breakfast ideas", "suggest", { meal: "BREAKFAST" }),
  a("recommend a vegetarian lunch", "suggest", { meal: "LUNCH", exclude: ["meat", "fish"] }),
  a("something light under 200 calories", "suggest"),
  a("dairy free snack ideas", "suggest", { meal: "SNACKS", exclude: ["dairy"] }),
  a("what can I still eat today", "suggest"),
  // help / out of scope
  a("help", "help"),
  a("what can you do", "help"),
  a("who won the world cup", "unknown"),
  a("write me a poem", "unknown"),
  a("is it ok to skip carbs entirely", "unknown"),
];

// What is wrong with how a question was read (empty = fully right)
export function scoreAsk(t: AskCase, u: Understood): string[] {
  const bad: string[] = [];
  if (u.intent !== t.intent) bad.push(`intent ${u.intent} (wanted ${t.intent})`);
  if (t.nutrient !== undefined && u.nutrient !== t.nutrient) bad.push(`nutrient ${u.nutrient} (wanted ${t.nutrient})`);
  if (t.offset !== undefined && u.dayOffset !== t.offset) bad.push(`day ${u.dayOffset} (wanted ${t.offset})`);
  if (t.range && u.range !== t.range) bad.push(`range ${u.range} (wanted ${t.range})`);
  if (t.meal !== undefined && u.meal !== t.meal) bad.push(`meal ${u.meal} (wanted ${t.meal})`);
  if (t.food !== undefined && u.food !== t.food) bad.push(`food "${u.food}" (wanted "${t.food}")`);
  if (t.exclude && [...t.exclude].sort().join() !== [...u.prefs.exclude].sort().join()) bad.push(`exclude ${u.prefs.exclude} (wanted ${t.exclude})`);
  if (t.highProtein && !u.prefs.highProtein) bad.push("high protein not seen");
  return bad;
}

// ---- Hold-out questions for the final report: written after the rules were tuned, never used to change them ----
export const ASKHOLD: AskCase[] = [
  a("how many calories have i consumed today", "total", { nutrient: "kcal" }),
  a("total protein for today", "total", { nutrient: "protein" }),
  a("how much fat did i eat yesterday", "total", { nutrient: "fat", offset: -1 }),
  a("did i eat enough protein today", "total", { nutrient: "protein" }),
  a("calories this week", "total", { nutrient: "kcal", range: "week" }),
  a("average carbs per day over the last 7 days", "total", { nutrient: "carbs", range: "week" }),
  a("how am i doing", "total", { nutrient: null }),
  a("how many calories are left for the day", "remaining", { nutrient: "kcal" }),
  a("protein remaining", "remaining", { nutrient: "protein" }),
  a("how many more carbs can i have", "remaining", { nutrient: "carbs" }),
  a("what do my goals look like", "goal"),
  a("what is my fat target", "goal", { nutrient: "fat" }),
  a("list what i ate for breakfast", "history", { meal: "BREAKFAST" }),
  a("show me what i ate yesterday", "history", { offset: -1 }),
  a("which meal was the highest in fat", "top", { nutrient: "fat" }),
  a("calories in a bowl of oatmeal", "food_info", { nutrient: "kcal", food: "a bowl of oatmeal" }),
  a("how much sugar is in a can of cola", "food_info", { nutrient: "sugar", food: "a can of cola" }),
  a("protein in 100g tofu", "food_info", { nutrient: "protein", food: "100g tofu" }),
  a("how many calories in 2 eggs and toast", "food_info", { nutrient: "kcal", food: "2 eggs and toast" }),
  a("is a croissant high in fat", "food_info", { nutrient: "fat", food: "a croissant" }),
  a("would two slices of pizza fit my day", "fits", { food: "two slices of pizza" }),
  a("can i eat a bowl of rice tonight", "fits", { food: "a bowl of rice" }),
  a("what should i make for lunch", "suggest", { meal: "LUNCH" }),
  a("gluten free breakfast ideas", "suggest", { meal: "BREAKFAST", exclude: ["gluten"] }),
  a("i want a snack with lots of protein", "suggest", { meal: "SNACKS", highProtein: true }),
  a("give me a low carb dinner", "suggest", { meal: "DINNER" }),
  a("hello", "help"),
  a("what is the capital of france", "unknown"),
  a("tell me a joke", "unknown"),
  a("how many steps did i walk", "unknown"),
];

// Second unseen set, written after the first round of fixes
export const ASKHOLD2: AskCase[] = [
  a("how many steps have i taken", "unknown"),
  a("who is the best football player", "unknown"),
  a("what is the weather today", "unknown"),
  a("do you like pizza", "unknown"),
  a("how many hours should i sleep", "unknown"),
  a("how much did i eat today", "total", { nutrient: null }),
  a("my carbs yesterday", "total", { nutrient: "carbs", offset: -1 }),
  a("average calories per day", "total", { nutrient: "kcal", range: "week" }),
  a("protein left", "remaining", { nutrient: "protein" }),
  a("what is my daily calorie target", "goal", { nutrient: "kcal" }),
  a("list my meals today", "history"),
  a("which food had the most protein", "top", { nutrient: "protein" }),
  a("how much protein in 3 eggs", "food_info", { nutrient: "protein", food: "3 eggs" }),
  a("can i have a donut", "fits", { food: "a donut" }),
  a("ideas for a vegan dinner", "suggest", { meal: "DINNER", exclude: ["meat", "fish", "dairy", "egg"] }),
  a("dairy free snack", "suggest", { meal: "SNACKS", exclude: ["dairy"] }),
];