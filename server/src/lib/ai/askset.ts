// Questions with the reading a careful person would give them (used by ai:ask-eval)
import type { Intent } from "./understand.js";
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