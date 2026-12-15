// Turns "I had 3 eggs and a cup of rice for breakfast" into items: quantity, unit and a food phrase.
// Plain rules, no model. The same output shape is what the local language model will produce later.

export type Unit =
  | "g" | "kg" | "oz" | "lb" | "ml" | "l" | "fl_oz"
  | "cup" | "tbsp" | "tsp" | "slice" | "glass" | "bowl" | "plate" | "handful"
  | "can" | "bottle" | "serving" | "scoop" | "bar" | "clove" | "piece" | "count";

export const ALL_UNITS: Unit[] = ["g", "kg", "oz", "lb", "ml", "l", "fl_oz", "cup", "tbsp", "tsp", "slice", "glass", "bowl", "plate", "handful", "can", "bottle", "serving", "scoop", "bar", "clove", "piece", "count"];

export type Meal = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACKS";

export type ParsedItem = {
  raw: string;
  phrase: string; // cleaned food words, e.g. "brown rice"
  tokens: string[]; // singular search words, states removed: ["brown", "rice"]
  states: string[]; // how it was prepared: ["fried"]
  quantity: number | null; // null = the user gave no amount
  unit: Unit | null; // "count" = a bare number ("3 eggs")
  // Only when the language model read the sentence:
  said?: string; // the food as the model named it ("double cheeseburger")
  brand?: string; // restaurant or brand ("McDonald's"), "" if none
  plain?: string; // the same food in everyday words ("fried chicken sandwich"), "" if the same as the phrase
};

export type ParsedText = { meal: Meal | null; items: ParsedItem[] };

export const UNIT_WORDS: Record<string, Unit> = {
  g: "g", gr: "g", grs: "g", grm: "g", grms: "g", gram: "g", grams: "g", gm: "g", gms: "g", kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  oz: "oz", ounce: "oz", ounces: "oz", lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
  ml: "ml", milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml", l: "l", liter: "l", liters: "l", litre: "l", litres: "l",
  floz: "fl_oz",
  cup: "cup", cups: "cup",
  tbsp: "tbsp", tbsps: "tbsp", tbs: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
  tsp: "tsp", tsps: "tsp", teaspoon: "tsp", teaspoons: "tsp",
  slice: "slice", slices: "slice", piece: "piece", pieces: "piece", pc: "piece", pcs: "piece",
  glass: "glass", glasses: "glass", bowl: "bowl", bowls: "bowl", plate: "plate", plates: "plate",
  handful: "handful", handfuls: "handful", can: "can", cans: "can", tin: "can", tins: "can", mug: "cup", mugs: "cup",
  packet: "serving", packets: "serving", pack: "serving", packs: "serving", bag: "serving", bags: "serving", portion: "serving", portions: "serving", bottle: "bottle", bottles: "bottle",
  serving: "serving", servings: "serving", scoop: "scoop", scoops: "scoop", bar: "bar", bars: "bar", clove: "clove", cloves: "clove",
};

const NUMBER_WORDS: [string, number][] = [
  ["half a dozen", 6], ["a dozen", 12], ["dozen", 12], ["a couple of", 2], ["a couple", 2], ["couple of", 2], 
  ["three quarters of", 0.75], ["three quarters", 0.75], ["a quarter of", 0.25], ["quarter of", 0.25], ["a quarter", 0.25], ["quarter", 0.25],
  ["half an", 0.5], ["half a", 0.5], ["half of", 0.5], ["half", 0.5],
  ["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10],
  ["eleven", 11], ["twelve", 12], ["fifteen", 15], ["twenty", 20], ["an", 1], ["a", 1],
];

const FRACTIONS: Record<string, string> = { "½": " 1/2", "¼": " 1/4", "¾": " 3/4", "⅓": " 1/3", "⅔": " 2/3" };

// Words that describe how a food was prepared; the key is the name we keep, the value is what the user may type
const STATES: [string, string][] = [
  ["hard-boiled", "hard boiled|hard-boiled|hardboiled"], ["boiled", "soft boiled|soft-boiled|boiled"],
  ["fried", "pan fried|pan-fried|deep fried|deep-fried|stir fried|stir-fried|fried|sauteed|sautéed|over easy|over medium|over hard|sunny side up"],
  ["grilled", "grilled|broiled|bbq|barbecued"], ["baked", "baked"], ["roasted", "roasted"], ["steamed", "steamed"],
  ["scrambled", "scrambled"], ["poached", "poached"], ["toasted", "toasted"], ["raw", "raw|uncooked"], ["cooked", "cooked"],
  ["canned", "canned|tinned"], ["frozen", "frozen"], ["dried", "dried|dry"], ["smoked", "smoked"], ["fresh", "fresh"],
];

// Foods whose names contain "and"/"with" but are one food
const PROTECTED = [
  "mac and cheese", "macaroni and cheese", "fish and chips", "bread and butter", "salt and pepper", "peanut butter and jelly",
  "rice and beans", "half and half", "sweet and sour", "oil and vinegar", "salt and vinegar", "chicken and waffles", "cheese and onion",
  "ham and cheese", "surf and turf", "pork and beans", "beans and rice", "bangers and mash", "biscuits and gravy", "cookies and cream",
];
const DISH_WORDS = /\b(sandwich|burger|wrap|salad|soup|omelet|omelette|pizza|smoothie|shake|stew|curry|casserole|burrito|taco|sushi|pie)\b/;
const NOISE_LEAD = /^(?:i\s+(?:just\s+|also\s+|then\s+)?(?:ate|had|eat|have|drank|consumed|finished|got)|i'?ve\s+(?:eaten|had)|i'?m\s+having|today\s+i\s+(?:ate|had)|log|add|ate|had)\b[:,]?\s*/;
const NOT_EXCEPTIONS = new Set(["fries", "chips", "greens", "hummus", "couscous", "molasses", "asparagus", "grits", "swiss", "citrus", "bass"]);

function singular(word: string): string {
  if (/(cookie|brownie|veggie|smoothie|hoagie|calorie|selfie)s$/.test(word)) return word.slice(0, -1); // -ie words keep their e
  if (word.length <= 3 || NOT_EXCEPTIONS.has(word)) return word;
  if (/(ss|us|is|ous)$/.test(word)) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(oes|ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function detectMeal(text: string): { text: string; meal: Meal | null } {
  let meal: Meal | null = null;
  const pick = (w: string): Meal => (/^(breakfast|brunch)$/.test(w) ? "BREAKFAST" : w === "lunch" ? "LUNCH" : /^(dinner|supper)$/.test(w) ? "DINNER" : "SNACKS");
  const trailing = /\s*\b(?:for|at|during|as)\s+(?:my\s+|the\s+|an?\s+)?(breakfast|brunch|lunch|dinner|supper|snacks?)\b\s*\.?\s*$/;
  const leading = /^\s*(?:for\s+|my\s+)?(breakfast|brunch|lunch|dinner|supper|snacks?)\s*(?:[:\-,]|\s(?:was|is)\b)\s*/;
  const inner = /\s*\b(?:for|at|as)\s+(?:my\s+|the\s+|an?\s+)?(breakfast|brunch|lunch|dinner|supper|snacks?)\b\s*,?\s*/;
  for (const re of [trailing, leading, inner]) {
    const m = text.match(re);
    if (m) {
      meal = pick(m[1]);
      text = text.replace(re, re === inner ? " " : "");
      break;
    }
  }
  return { text, meal };
}

function takeQuantity(input: string): { qty: number; rest: string } | null {
  const s = input.trim();
  let m: RegExpMatchArray | null;
  const finish = (qty: number, rest: string) => {
    const half = rest.match(/^\s+and\s+(?:a\s+)?(half|quarter)\b/);
    if (half) {
      qty += half[1] === "half" ? 0.5 : 0.25;
      rest = rest.slice(half[0].length);
    }
    return { qty, rest: rest.replace(/^\s*x\b\s*/, " ") };
  };
  if ((m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?)(?![\d/])/))) {
    const a = parseFloat(m[1].replace(",", "."));
    const b = parseFloat(m[2].replace(",", "."));
    return finish((a + b) / 2, s.slice(m[0].length));
  }
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)\b/))) return finish(Number(m[1]) + Number(m[2]) / Number(m[3]), s.slice(m[0].length));
  if ((m = s.match(/^(\d+)\/(\d+)\b/))) return finish(Number(m[1]) / Number(m[2]), s.slice(m[0].length));
  if ((m = s.match(/^(\d+(?:[.,]\d+)?)/))) return finish(parseFloat(m[1].replace(",", ".")), s.slice(m[0].length));
  for (const [word, value] of NUMBER_WORDS) {
    if (s === word || s.startsWith(`${word} `) || s.startsWith(`${word}-`)) return finish(value, s.slice(word.length));
  }
  return null;
}

function takeUnit(rest: string): { unit: Unit; unitWord: string; rest: string } | null {
  const m = rest.match(/^\s*([a-z]+)\b\.?/);
  if (!m) return null;
  const unit = UNIT_WORDS[m[1]];
  if (!unit) return null;
  return { unit, unitWord: m[1], rest: rest.slice(m[0].length).replace(/^\s+of\b/, "") };
}

function extractStates(words: string): { rest: string; states: string[] } {
  const states: string[] = [];
  let rest = ` ${words} `;
  for (const [key, forms] of STATES) {
    const re = new RegExp(`\\s(?:${forms})\\s`, "g");
    if (re.test(rest)) {
      states.push(key);
      rest = rest.replace(new RegExp(`\\s(?:${forms})(?=\\s)`, "g"), " ");
    }
  }
  return { rest: rest.trim().replace(/\s+/g, " "), states };
}

function parseSegment(rawSegment: string): ParsedItem | null {
  const raw = rawSegment.trim();
  let text = raw.toLowerCase().replace(/[()]/g, " ").replace(/\b(fl\.?\s*oz|fluid\s+ounces?)\b/g, "floz");
  for (const [k, v] of Object.entries(FRACTIONS)) text = text.split(k).join(v);
  text = text.replace(/[.!?]+$/g, "").replace(/\s+/g, " ").trim();
  // Filler at the start of a piece: "i think i had around", "my usual:", "snacked on some", "leftover"
  const FILLER = /^(?:a few|few|several|a lot of|lots of|plenty of|so|well|um|uh|okay|ok|i|think|guess|probably|usual|the usual|snacked on|munched on|nibbled on|grabbed|got|bought|ordered|picked up|made|cooked|enjoyed|finished|ate|had|drank|put|added|mixed in|mixed|poured|threw in|used|on|about|around|roughly|approximately|approx\.?|like|some|my|just|only|maybe|leftovers?)\b[\s:,]*/;
  for (let guard = 0; guard < 8; guard++) {
    const next = text.replace(FILLER, "");
    if (next === text) break;
    text = next;
  }
  // "a bit of rice", "a lot of chicken": no real amount
  text = text.replace(/^(?:a\s+)?(?:bit|little|lot|bunch|ton)\s+of\s+/, "");
  // "no toast", "without sugar": something the person did not eat
  if (/^(?:no|without|not|skipped|skip|except|minus)\b/.test(text)) return null;
  if (!text) return null;

  let quantity: number | null = null;
  let unit: Unit | null = null;
  let phrase = text;

  // "a big bowl of rice", "one tall glass": size words do not change which food it is
  const SIZE = /^(?:small|big|large|tall|huge|tiny|medium)\s+/;
  text = text.replace(/^(\d+(?:[.,]\d+)?|an?|one|half an?|half)\s+(?:small|big|large|tall|huge|tiny|medium)\s+(?!mac\b)(?=[a-z])/, (_m, a: string) => `${a} `);
  text = text.replace(/^(?:an?|one)\s+(?=\d+(?:[.,]\d+)?\s*(?:g|gr|grams?|kg|oz|lbs?|ml|l|litres?|liters?)\b)/, "");
  const q = takeQuantity(text);
  if (!q) {
    // "bowl of cereal" with no number means one bowl
    const bare = text.replace(SIZE, "").match(/^([a-z]+)\s+of\s+(.+)$/);
    if (bare && UNIT_WORDS[bare[1]] && !["g", "kg", "oz", "lb", "ml", "l", "fl_oz"].includes(UNIT_WORDS[bare[1]])) text = `1 ${bare[1]} of ${bare[2]}`;
  }
  const q2 = q ?? takeQuantity(text);
  if (q2) {
    quantity = q2.qty;
    // "half a cup", "three quarters of a cup": skip the article before the unit
    const u = takeUnit(q2.rest) ?? takeUnit(q2.rest.replace(/^\s+an?\s+/, " "));
    if (u) {
      unit = u.unit;
      phrase = u.rest.trim();
      if (["g", "kg", "oz", "lb", "ml", "l", "fl_oz"].includes(unit)) phrase = phrase.replace(/^(?:can|cans|bottle|bottles|glass|glasses|cup|cups|bowl|bowls|pack|packet|tub|carton)\s+of\s+/, "");
      if (!phrase) {
        phrase = u.unitWord; // "2 bars" -> the bar is the food
        unit = "count";
      }
    } else {
      unit = "count";
      phrase = q2.rest.trim();
    }
  } else {
    // "rice 200g", "chicken breast - 150 g", "eggs x3"
    const t = text.match(/^(.*?)[\s\-–:,]*\(?(\d+(?:[.,]\d+)?)\s*([a-z]+)\)?$/) ?? null;
    const x = text.match(/^(.*?)\s*x\s*(\d+)$/);
    if (t && UNIT_WORDS[t[3]] && t[1].trim()) {
      quantity = parseFloat(t[2].replace(",", "."));
      unit = UNIT_WORDS[t[3]];
      phrase = t[1].trim();
    } else if (x && x[1].trim()) {
      quantity = Number(x[2]);
      unit = "count";
      phrase = x[1].trim();
    }
  }

  phrase = phrase.replace(/^(?:of|the|some|a|an|my)\s+/, "").replace(/^(?:small|big|large|tall|huge|tiny|medium|regular)\s+(?!mac\b)(?=\p{L}{3})/u, "").replace(/\s+(?:please|thanks)$/, "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
  const { rest, states } = extractStates(phrase);
  const tokens = rest.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(singular);
  if (tokens.length === 0) return null;
  return { raw, phrase: rest || phrase, tokens, states, quantity, unit };
}

const STARTS_WITH_AMOUNT = /^\s*(?:\d|[½¼¾⅓⅔]|an?\s|one\b|two\b|three\b|four\b|five\b|six\b|seven\b|eight\b|nine\b|ten\b|half\b|couple\b|few\b|some\b|dozen\b)/i;

export function parseText(input: string): ParsedText {
  let text = input.toLowerCase().replace(/\r/g, "\n").trim();
  text = text.replace(/\bthree-quarters?\b/g, "three quarters");
  const mealResult = detectMeal(text);
  text = mealResult.text;
  text = text.replace(/\b(?:today|this morning|this afternoon|tonight|earlier|just now|right now)\b/g, " ").replace(NOISE_LEAD, "").trim();

  // "one and a half cups" / "2 and a half cups" must not be split on "and"
  const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  text = text.replace(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+and\s+(?:a\s+)?(half|quarter)\b/g, (_m, a: string, b: string) => {
    const base = /^\d+$/.test(a) ? Number(a) : WORD_NUM[a];
    return String(base + (b === "half" ? 0.5 : 0.25));
  });

  // Keep "mac and cheese" in one piece
  const shields = new Map<string, string>();
  PROTECTED.forEach((p, i) => {
    const key = `§${i}§`;
    if (text.includes(p)) {
      shields.set(key, p);
      text = text.split(p).join(key);
    }
  });

  // Split on commas and joining words; "and"/"with" before a dish word stays inside the item ("egg and cheese sandwich")
  const pieces = text.split(/(\s*(?:,|;|\n|\+|&|\band\b|\bwith\b|\bplus\b|\bthen\b|\balong with\b)\s*)/);
  const segments: string[] = [];
  let current = pieces[0] ?? "";
  for (let i = 1; i < pieces.length; i += 2) {
    const sep = pieces[i];
    const next = pieces[i + 1] ?? "";
    const weak = /\b(and|with|plus)\b|&|\+/.test(sep);
    // "egg and cheese sandwich" is one dish, but "rice with curry" is two foods (the dish word stands alone)
    if (weak && DISH_WORDS.test(next) && !STARTS_WITH_AMOUNT.test(next) && next.trim().split(/\s+/).length > 1) {
      current += ` and ${next}`;
    } else {
      segments.push(current);
      current = next;
    }
  }
  segments.push(current);

  const items: ParsedItem[] = [];
  for (let segment of segments) {
    for (const [key, value] of shields) segment = segment.split(key).join(value);
    const clean = segment.replace(NOISE_LEAD, "").trim();
    if (!clean) continue;
    const item = parseSegment(clean);
    if (!item) continue;
    // "almonds, roughly 30 grams" / "pizza, about 2 slices": an amount alone belongs to the food before it
    const prev = items[items.length - 1];
    const unitOnly = item.tokens.length === 1 ? UNIT_WORDS[item.tokens[0]] : undefined;
    if (prev && prev.quantity === null && item.quantity !== null && item.unit === "count" && unitOnly && unitOnly !== "bar" && unitOnly !== "can") {
      prev.quantity = item.quantity;
      prev.unit = unitOnly;
      continue;
    }
    items.push(item);
  }
  return { meal: mealResult.meal, items };
}

// Used as the key for "what this person meant last time"
export function phraseKey(item: Pick<ParsedItem, "tokens" | "states">): string {
  return `${item.tokens.join(" ")}${item.states.length ? `|${[...item.states].sort().join(",")}` : ""}`.slice(0, 120);
}

// Builds an item from what the language model returned (food words, amount, unit), with the same cleaning the rules use
export function itemFromModel(food: string, quantity: number | null, unit: Unit | null): ParsedItem | null {
  const cleaned = food.toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim().replace(/^(?:of|the|some|a|an|my)\s+/, "");
  const { rest, states } = extractStates(cleaned);
  const tokens = rest.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(singular);
  if (tokens.length === 0) return null;
  const amount = quantity !== null && quantity > 0 ? quantity : null;
  return {
    raw: [amount ?? "", amount !== null && unit && unit !== "count" ? unit.replace("_", " ") : "", food].filter((x) => x !== "").join(" "),
    phrase: rest || cleaned,
    tokens,
    states,
    quantity: amount,
    unit: amount === null ? null : unit ?? "count",
  };
}

// "30 grams" / "2 slices" / "x3" written right after a food ("almonds, roughly 30 grams")
export function amountAfter(tail: string): { quantity: number; unit: Unit } | null {
  const m = tail.toLowerCase().match(/^\s*[,:\-–(]?\s*(?:about\s+|around\s+|roughly\s+|approximately\s+)?(\d+(?:[.,]\d+)?)\s*([a-z]+)\b/);
  if (!m) return null;
  const unit = UNIT_WORDS[m[2]];
  return unit ? { quantity: parseFloat(m[1].replace(",", ".")), unit } : null;
}