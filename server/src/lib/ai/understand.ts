// Works out what a question is asking: which kind of question, which nutrient, which day, which meal, which food.
// Plain rules first; the language model is only asked when the rules cannot tell (see answer.ts).
import type { Meal, Nutrient } from "./diary.js";
import type { LlmIntent } from "./llm.js";

export type Intent = "total" | "remaining" | "goal" | "history" | "top" | "food_info" | "fits" | "suggest" | "help" | "unknown";

export type Prefs = {
  highProtein: boolean;
  lowCarb: boolean;
  lowFat: boolean;
  light: boolean; // low calorie
  maxKcal: number | null;
  exclude: string[]; // meat, fish, dairy, egg, nuts, gluten
  include: string[]; // "dinner ideas with chicken" -> ["chicken"]
};

export type Understood = {
  intent: Intent;
  nutrient: Nutrient | null;
  range: "day" | "week";
  dayOffset: number; // 0 = today, -1 = yesterday
  date: string | null; // an exact YYYY-MM-DD written in the question
  meal: Meal | null;
  food: string | null; // "3 eggs and a cup of rice"
  prefs: Prefs;
  via: "rules" | "model";
};

export const noPrefs = (): Prefs => ({ highProtein: false, lowCarb: false, lowFat: false, light: false, maxKcal: null, exclude: [], include: [] });

const NUTRIENTS: [Nutrient, RegExp][] = [
  ["kcal", /\b(calories?|kcals?|cals?|energy)\b/],
  ["protein", /\bproteins?\b/],
  ["carbs", /\b(carbs?|carbohydrates?)\b/],
  ["fat", /\bfats?\b/],
  ["fiber", /\bfib(?:er|re)\b/],
  ["sugar", /\bsugars?\b/],
  ["sodiumMg", /\b(sodium|salt)\b/],
];

export const norm = (q: string) => q.toLowerCase().replace(/[’`]/g, "'").replace(/[?!]+/g, " ").replace(/\s+/g, " ").trim();

function nutrientOf(q: string): Nutrient | null {
  let best: { n: Nutrient; at: number } | null = null;
  for (const [n, re] of NUTRIENTS) {
    const m = re.exec(q);
    if (m && (!best || m.index < best.at)) best = { n, at: m.index };
  }
  return best?.n ?? null;
}

function mealOf(q: string): Meal | null {
  const m = q.match(/\b(breakfast|brunch|lunch|dinner|supper|snacks?)\b/);
  if (!m) return null;
  return /^(breakfast|brunch)$/.test(m[1]) ? "BREAKFAST" : m[1] === "lunch" ? "LUNCH" : /^(dinner|supper)$/.test(m[1]) ? "DINNER" : "SNACKS";
}

export function prefsOf(q: string): Prefs {
  const p = noPrefs();
  p.highProtein = /\b(high[- ]protein|protein[- ]rich|lots of protein|more protein|muscle|protein heavy)\b/.test(q);
  p.lowCarb = /\b(low[- ]carb|keto|no carbs|fewer carbs|less carbs)\b/.test(q);
  p.lowFat = /\b(low[- ]fat|less fat|fat[- ]free)\b/.test(q);
  p.light = /\b(light|low[- ]cal(?:orie)?s?|something small|small snack|few calories|under 200)\b/.test(q);
  const cap = q.match(/\b(?:under|below|less than|max(?:imum)?|at most|up to|no more than)\s+(\d{2,4})\s*(?:kcal|cal|calories)?\b/);
  if (cap) p.maxKcal = Number(cap[1]);
  const ex = new Set<string>();
  if (/\bvegan\b/.test(q)) ["meat", "fish", "dairy", "egg"].forEach((x) => ex.add(x));
  if (/\b(vegetarian|veggie)\b/.test(q)) ["meat", "fish"].forEach((x) => ex.add(x));
  if (/\bpescatarian\b/.test(q)) ex.add("meat");
  if (/\b(dairy[- ]free|no dairy|without dairy|lactose)\b/.test(q)) ex.add("dairy");
  if (/\b(nut[- ]free|no nuts?|nut allergy|peanut allergy)\b/.test(q)) ex.add("nuts");
  if (/\b(gluten[- ]free|no gluten|celiac|coeliac)\b/.test(q)) ex.add("gluten");
  if (/\b(no meat|without meat|meat[- ]free)\b/.test(q)) ex.add("meat");
  if (/\b(no fish|without fish|no seafood)\b/.test(q)) ex.add("fish");
  if (/\b(egg[- ]free|no eggs?)\b/.test(q)) ex.add("egg");
  p.exclude = Array.from(ex);
  // "ideas with chicken", "something with eggs and rice", "a snack using oats"
  const withPart = q.match(/\b(?:with|using|including|containing|that has|made with)\s+(?:some\s+)?([a-z][a-z ]{2,40}?)(?:\s+(?:for|please|tonight|today|under|below|and no|but)\b|$)/);
  if (withPart && !/^(?:no|out|less|more|few|fewer|low|high|lots)\b/.test(withPart[1])) {
    p.include = withPart[1].split(/\s+(?:and|or)\s+|,\s*/).map((w) => w.trim().replace(/s$/, "")).filter((w) => w.length >= 3).slice(0, 3);
  }
  return p;
}

const PERSONAL = /\b(did i|have i|do i|i ate|i had|i've|i have (?:eaten|had|consumed)|my|so far|i eat|i've eaten|am i|how am i|i consumed)\b/;
const SUGGEST = /\b(suggest|suggestion|recommend|recommendations?|ideas?|what (?:should|can|could|shall) i (?:still |also |even )?(?:eat|have|snack|cook|make|order)|what to (?:eat|have|cook|make)|something (?:to eat|healthy|light|high|low)|i(?:'m| am) hungry|hungry|meal plan|what(?:'s| is) a good (?:snack|meal|breakfast|lunch|dinner)|good (?:snack|meal|breakfast|lunch|dinner) (?:ideas?|options?))\b/;
const FITS = /\b(?:can|could|may|should) i (?:still )?(?:eat|have|afford|fit|add|get)\b|\bwould (?:that|it|this|.+?) (?:fit|put me over|push me over|blow)\b|\bdoes (?:that|this|it) fit\b|\bfit (?:in|into) my (?:macros|goal|calories|day)\b|\broom for (?!(?:breakfast|brunch|lunch|dinner|supper|snacks?|today|tonight|more|something|anything)\b)\w/;
const REMAINING = /\b(left|remaining|remain|to go|how far (?:am i |off )?(?:from|off|to)|still (?:need|have|eat|allowed|can)|more (?:can|should|do|could) i|short of|(?:to|until) (?:hit|reach|meet|finish) (?:my )?(?:goal|target)|how (?:much|many) (?:more|else)|budget|how much room|room (?:do i have )?(?:left )?for)\b/;
const HISTORY = /\bwhat (?:did|have) i (?:eat|eaten|have|had|log|logged)\b|\b(?:show|list|tell) (?:me )?(?:my )?(?:food|foods|meals?|diary|log|everything)\b|\bmy (?:meals|diary|food log|log)\b|\bwhat i (?:ate|had)\b/;
const TOP = /\b(?:most|highest|biggest|largest|top|heaviest|worst)\b.*\b(?:calorie|calories|protein|carb|carbs|fat|sugar|sodium|salt|food|meal|item|thing)\b/;
// A question only counts as being about the diary when it names a nutrient, an eating word or a progress phrase
const EATING = /\b(eat|ate|eaten|eating|had|drink|drank|drinking|consum\w*|food|foods|meals?|calories?|kcal|macros?|diet|intake|breakfast|lunch|dinner|snacks?|nutrition)\b/;
const PROGRESS = /\b(so far|on track|summary|how am i doing|how'?s my day|hit my|reach(?:ed)? my|exceed(?:ed)?|over my (?:goal|target|calories)|under my (?:goal|target|calories))\b/;
const TOTAL_WORDS = new RegExp(`${EATING.source}|${PROGRESS.source}`);
const GOAL = /\bmy (?:daily )?(?:(?:calorie|calories|protein|carb|carbs|fat|macro|macros) )?(?:goals?|targets?)\b|\bwhat(?:'s| is) my (?:calorie|protein|carb|fat|daily)\b/;
const HELP = /^(?:help|hi|hello|hey|what can you do|what do you do|how does this work|commands|examples?)$/;

// "3 eggs and a cup of rice" from "how many calories in 3 eggs and a cup of rice"
function foodAfter(q: string): string | null {
  const strip = (s: string) =>
    s
      .replace(/\b(?:please|thanks|thank you|today|tonight|now|right now)\b/g, " ")
      .replace(/\b(?:and (?:still )?(?:stay|be|remain)|while staying|without going|without (?:blowing|breaking)|and not go|if i want).*$/, " ")
      .replace(/\b(?:have|has|contain|contains|in total|total|altogether|are there|is there)\s*$/, " ")
      .replace(/\b(?:for|at|as|during)\s+(?:my\s+|the\s+)?(?:breakfast|brunch|lunch|dinner|supper|snacks?)\s*$/, " ")
      .replace(/\s+/g, " ")
      .trim();
  let m = q.match(/\b(?:does|do)\s+(.+?)\s+(?:have|contain)\b/) ?? q.match(/\b(?:would|will|does|do)\s+(.+?)\s+(?:fit|put me over|push me over|blow)\b/);
  if (m) return strip(m[1]) || null;
  m = q.match(/\b(?:calories?|kcals?|cals?|protein|carbs?|carbohydrates?|fats?|fib(?:er|re)|sugar|sodium|salt|macros?|nutrition(?: facts| info| information)?|nutrients?)\b.*?\b(?:in|of|for)\s+(.+)$/);
  if (m) return strip(m[1]) || null;
  m = q.match(/\bwhat(?:'s| is| are) in\s+(.+)$/);
  if (m) return strip(m[1]) || null;
  m = q.match(/\broom for\s+(.+)$/) ?? q.match(/\b(?:eat|have|afford|fit|add|get)\s+(.+)$/);
  if (m && /^(?:to|so|for|in order|that|which|now|next|later|tonight|today|instead|more|something|anything)\b/.test(m[1])) return null; // "eat to hit my protein"
  if (m) return strip(m[1]) || null;
  return null;
}

export function understand(question: string): Understood {
  const q = norm(question);
  const out: Understood = { intent: "unknown", nutrient: nutrientOf(q), range: "day", dayOffset: 0, date: null, meal: mealOf(q), food: null, prefs: prefsOf(q), via: "rules" };

  const iso = q.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) out.date = iso[1];
  else if (/\byesterday\b/.test(q)) out.dayOffset = -1;
  if (/\b(this week|last week|past week|last 7 days|past 7 days|last seven days|weekly|per day|average|on average|daily average)\b/.test(q)) out.range = "week";

  const personal = PERSONAL.test(q);

  if (HELP.test(q)) out.intent = "help";
  else if (FITS.test(q) && foodAfter(q)) {
    out.intent = "fits";
    out.food = foodAfter(q);
  } else if (SUGGEST.test(q)) out.intent = "suggest";
  else if (REMAINING.test(q)) out.intent = "remaining";
  else if (HISTORY.test(q)) out.intent = "history";
  else if (TOP.test(q)) out.intent = "top";
  else if (GOAL.test(q) && !/\b(hit|reach(?:ed)?|meet|met|exceed(?:ed)?|enough|over|under|so far|ate|eat|eaten|had|did i|have i|intake|consumed|total)\b/.test(q)) out.intent = "goal";
  else if (!personal && foodAfter(q) && (out.nutrient || /\b(macros?|nutrition|nutrients?|what(?:'s| is| are) in)\b/.test(q))) {
    out.intent = "food_info";
    out.food = foodAfter(q);
  } else if ((personal || out.range === "week") && (out.nutrient || TOTAL_WORDS.test(q))) out.intent = "total";
  else if (out.nutrient && /\b(today|yesterday|this week)\b/.test(q)) out.intent = "total";
  // "lunch using rice and tuna", "dinner with lots of protein", "something without meat": a wish, not a diary question
  const p = out.prefs;
  const wish = p.include.length > 0 || p.exclude.length > 0 || p.highProtein || p.lowCarb || p.lowFat || p.light || p.maxKcal !== null;
  if (out.intent === "unknown" && wish && (out.meal || /\b(something|anything|ideas?|options?|food|meal)\b/.test(q)) && !personal) out.intent = "suggest";
  return out;
}

// Fold the model's labels into what the rules already found (the rules keep what they are sure of)
export function applyModelIntent(u: Understood, result: LlmIntent, question = ""): Understood {
  // A small model sometimes files an off-topic question under "total" ("how many steps have I taken"):
  // a diary question must still name a nutrient, an eating word or a progress phrase
  const q = norm(question);
  const diary = result.intent === "total" || result.intent === "history" || result.intent === "top" || result.intent === "goal" || result.intent === "remaining";
  if (diary && question && result.nutrient === "none" && !u.nutrient && !EATING.test(q) && !PROGRESS.test(q)) return u;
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
}