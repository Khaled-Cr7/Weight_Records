// Turns "2 cups" into grams for one specific food: its own measures first, then our staple notes, then a plain estimate the user can adjust.
import type { Unit } from "./parseText.js";
import type { Staple } from "./staples.js";

export type Portion = { label: string; grams: number };

export type Amount = {
  grams: number;
  quantity: number;
  unit: Unit | null;
  portionLabel: string | null; // set only when the food's own measure was used exactly ("1 cup")
  servings: number | null;
  basis: "grams" | "portion" | "staple" | "estimate";
  estimated: boolean; // true = a guess the person should check
  assumedQuantity: boolean; // true = they gave no amount
  note: string | null;
};

// Rough grams for a unit when we know nothing else about the food
const GENERIC_GRAMS: Partial<Record<Unit, number>> = {
  cup: 240, tbsp: 15, tsp: 5, slice: 30, piece: 100, count: 100, glass: 240, bowl: 300, plate: 300,
  handful: 30, can: 330, bottle: 500, serving: 100, scoop: 30, bar: 50, clove: 5,
};

const MASS: Partial<Record<Unit, number>> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6, ml: 1, l: 1000, fl_oz: 29.57 };

const VOLUME_WORD = /\b(cup|cups|tbsp|tablespoon|tsp|teaspoon|fl\.? ?oz|ml|liter|litre|quart|pint|gallon)\b/;
const WEIGHT_WORD = /^(oz|ounce|g|gram|lb|pound|kg)\b/;
const CUP_QUALIFIER = /\b(chopped|sliced|diced|shredded|crumbled|pieces|mashed|pureed|puree|packed|grated|melted|cubes|strips|halves|whole)\b/;

type Parsed = { amount: number; desc: string; grams: number; label: string };

function parsePortion(p: Portion): Parsed {
  const m = p.label.trim().match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)?\s*(.*)$/);
  let amount = 1;
  if (m?.[1]) {
    const t = m[1];
    if (t.includes("/")) {
      const parts = t.split(/\s+/);
      amount = parts.length === 2 ? Number(parts[0]) + eval2(parts[1]) : eval2(parts[0]);
    } else amount = Number(t);
  }
  if (!(amount > 0)) amount = 1;
  // "6 inch sub", "14\" pizza", "12 inch sub": the number is the size of one item, not a count
  if (m?.[1] && /^(inch|in\b|"|-inch|cm\b)/i.test((m?.[2] ?? "").trim())) amount = 1;
  const desc = (m?.[2] ?? p.label).split("(")[0].trim().toLowerCase();
  return { amount, desc, grams: p.grams, label: p.label };
}
const eval2 = (f: string) => {
  const [a, b] = f.split("/").map(Number);
  return b ? a / b : a;
};

const perUnit = (p: Parsed) => p.grams / p.amount;

function pickFor(unit: Unit, parsed: Parsed[], large = false): Parsed | null {
  // Several sizes ("small or thin slice", "medium or regular slice", "large"): the medium/regular one
  const by = (re: RegExp) => {
    const all = parsed.filter((p) => re.test(p.desc));
    const full = all.filter((p) => !/\b(mini|miniature|fun size|snack size|bite size|bite-size|kids?)\b/.test(p.desc)); // "a chocolate bar" is not the mini one
    const hits = full.length > 0 ? full : all;
    return hits.find((p) => /medium|regular|average|\bnfs\b/.test(p.desc)) ?? hits[0];
  };
  switch (unit) {
    case "cup": {
      const cups = parsed.filter((p) => /^cups?\b/.test(p.desc));
      return cups.sort((a, b) => Number(CUP_QUALIFIER.test(a.desc)) - Number(CUP_QUALIFIER.test(b.desc)) || Number(a.desc !== "cup") - Number(b.desc !== "cup"))[0] ?? null;
    }
    case "tbsp": return by(/^(tbsp|tablespoon)/) ?? null;
    case "tsp": return by(/^(tsp|teaspoon)/) ?? null;
    case "slice": return by(/\bslices?\b/) ?? by(/\bpieces?\b/) ?? null; // pizza and cake are counted in "pieces"
    case "can": return by(/\bcan\b/) ?? null;
    case "bottle": return by(/\bbottle\b/) ?? null;
    case "scoop": return by(/\bscoop\b/) ?? null;
    case "bar": return by(/\bbar\b/) ?? null;
    case "clove": return by(/\bclove\b/) ?? null;
    case "glass": return by(/\bglass\b/) ?? null;
    case "bowl": return by(/\bbowl\b/) ?? null;
    case "plate": return by(/\bplate\b/) ?? null;
    case "serving": return by(/\bserving\b/) ?? null;
    case "piece": return by(/\bpieces?\b/) ?? countPortion(parsed, large);
    case "count": return countPortion(parsed, large);
    default: return null;
  }
}

// "1 medium", "1 large", "1 egg", "1 slice": a measure that counts the food rather than weighing or pouring it
function countPortion(parsed: Parsed[], large = false): Parsed | null {
  const counted = parsed.filter((p) => !VOLUME_WORD.test(p.desc) && !WEIGHT_WORD.test(p.desc) && !/^(serving|package|container|packet|portion)/.test(p.desc));
  const fullSize = counted.filter((p) => !/\b(mini|miniature|fun size|snack size|bite size|bite-size|kids?)\b/.test(p.desc));
  const eligible = fullSize.length > 0 ? fullSize : counted;
  const plain = (p: Parsed) => /\b(each|whole|piece|unit|item|egg|fruit|banana|apple|orange)\b/.test(p.desc);
  // "a coke" is a can, not a fast-food cup
  const can = eligible.find((p) => /^can\b/.test(p.desc));
  if (can) return can;
  const sized = large ? [/\blarge\b/, /medium|regular/] : [/medium|regular/];
  for (const re of sized) {
    const hit = eligible.find((p) => re.test(p.desc));
    if (hit) return hit;
  }
  return eligible.find(plain) ?? eligible.find((p) => /\blarge\b/.test(p.desc)) ?? eligible[0] ?? null;
}

const R = (x: number) => Math.round(x * 100) / 100;

export function resolveAmount(quantity: number | null, unit: Unit | null, portions: Portion[], staple: Staple | null, foodName = ""): Amount {
  const parsed = portions.map(parsePortion);
  const large = /^egg\b/i.test(foodName); // eggs are eaten "large"; fruit "medium"
  const base = { portionLabel: null, servings: null, assumedQuantity: false, note: null } as const;

  // No amount typed: one normal serving of it
  if (quantity === null || unit === null) {
    const assumed = { assumedQuantity: true } as const;
    if (staple?.grams.serving) return { ...base, ...assumed, grams: staple.grams.serving, quantity: 1, unit: "serving", basis: "staple", estimated: true, note: "No amount given, so we assumed one usual serving." };
    const count = countPortion(parsed, large);
    // "some nuggets", "broccoli": one small piece (a nugget, a floret) is not what anyone eats, a usual handful of them is
    if (count && count.grams / count.amount < 25 && (count.grams / count.amount < 5 || /\b(piece|nugget|floweret|floret|spear|fry|fries|chip|berry|berries|grape|chip|crisp|cracker|almond|nut|olive|shrimp|meatball|wing|bite|tot|gyoza|dumpling|strawberr\w*|blueberr\w*|cherr\w*)s?\b/.test(count.desc))) {
      const several = parsed.filter((p) => p.amount >= 4 && p.amount <= 12 && !VOLUME_WORD.test(p.desc) && !WEIGHT_WORD.test(p.desc)).sort((x, y) => Math.abs(x.amount - 6) - Math.abs(y.amount - 6))[0];
      const cup = several ? null : pickFor("cup", parsed);
      const order = several ? null : parsed.find((p) => p.amount === 1 && p.grams >= 40 && /\b(order|serving|medium|regular|small)\b/.test(p.desc) && !WEIGHT_WORD.test(p.desc));
      const usual = several ?? order ?? (cup && cup.amount === 1 ? cup : null);
      if (usual) return { ...base, ...assumed, grams: R(usual.grams), quantity: 1, unit: "serving", portionLabel: usual.label, servings: 1, basis: "portion", estimated: true, note: `No amount given, so we assumed ${usual.label}.` };
    }
    if (count) return { ...base, ...assumed, grams: R(count.grams / count.amount), quantity: 1, unit: "count", portionLabel: count.amount === 1 ? count.label : null, servings: count.amount === 1 ? 1 : null, basis: "portion", estimated: false, note: "No amount given, so we assumed one." };
    if (staple?.grams.count) return { ...base, ...assumed, grams: staple.grams.count, quantity: 1, unit: "count", basis: "staple", estimated: true, note: "No amount given, so we assumed one." };
    if (parsed[0]) return { ...base, ...assumed, grams: R(parsed[0].grams / parsed[0].amount), quantity: 1, unit: "serving", portionLabel: parsed[0].amount === 1 ? parsed[0].label : null, servings: parsed[0].amount === 1 ? 1 : null, basis: "portion", estimated: false, note: "No amount given, so we assumed one serving." };
    return { ...base, ...assumed, grams: 100, quantity: 100, unit: "g", basis: "estimate", estimated: true, note: "No amount given, so we assumed 100 g." };
  }

  const mass = MASS[unit];
  if (mass !== undefined) return { ...base, grams: R(quantity * mass), quantity, unit, basis: "grams", estimated: false };

  // "a large fries", "a popcorn": one of a food counted in tiny pieces means one order of it, not one fry
  if (quantity === 1 && unit === "count") {
    const count = countPortion(parsed, large);
    if (count && count.grams / count.amount < 10 && (count.grams / count.amount < 2 || /\b(fry|fries|chips?|crisps?|kernels?|popcorn|crackers?|pretzels?|strips?)\b/.test(count.desc))) {
      const order = parsed.find((p) => p.amount === 1 && p.grams >= 40 && /\b(order|serving|medium|regular|small|bag|box)\b/.test(p.desc) && !WEIGHT_WORD.test(p.desc));
      const cup = order ? null : pickFor("cup", parsed);
      const usual = order ?? (cup && cup.amount === 1 ? cup : null);
      if (usual) return { ...base, grams: R(usual.grams), quantity: 1, unit: "serving", portionLabel: usual.label, servings: 1, basis: "portion", estimated: true, note: `We took one ${usual.label.replace(/^1\s+/, "")}. Adjust the grams if needed.` };
    }
  }
  const hit = pickFor(unit, parsed, large);
  if (hit) {
    const exact = hit.amount === 1;
    return { ...base, grams: R(quantity * perUnit(hit)), quantity, unit, portionLabel: exact ? hit.label : null, servings: exact ? quantity : null, basis: "portion", estimated: false };
  }

  // Not in the food's own measures: staple notes, then neighbours (glass = cup, bowl = 1.5 cups), then a plain guess
  const own = staple?.grams[unit];
  if (own) return { ...base, grams: R(quantity * own), quantity, unit, basis: "staple", estimated: true, note: `This food has no "${unit}" size, so this is an estimate. Adjust the grams if needed.` };
  const cup = pickFor("cup", parsed);
  const cupGrams = cup ? perUnit(cup) : staple?.grams.cup;
  if ((unit === "glass" || unit === "bowl") && cupGrams) {
    return { ...base, grams: R(quantity * cupGrams * (unit === "bowl" ? 1.5 : 1)), quantity, unit, basis: "staple", estimated: true, note: `This food has no "${unit}" size, so this is an estimate. Adjust the grams if needed.` };
  }
  // "4 oreos" for a packaged food with only a small "1 serving (11 g)" size: use that size per item rather than a blind 100 g each
  const smallServing = (unit === "count" || unit === "piece") ? parsed.find((p) => p.amount === 1 && /serving/.test(p.desc) && p.grams > 0 && p.grams <= 60) : undefined;
  if (smallServing) return { ...base, grams: R(quantity * smallServing.grams), quantity, unit, basis: "estimate", estimated: true, note: `This food has no size per piece, so we used one serving (${smallServing.grams} g) each. Adjust the grams if needed.` };
  const generic = GENERIC_GRAMS[unit] ?? 100;
  return { ...base, grams: R(quantity * generic), quantity, unit, basis: "estimate", estimated: true, note: `This food has no "${unit}" size, so we guessed ${generic} g each. Adjust the grams if needed.` };
}