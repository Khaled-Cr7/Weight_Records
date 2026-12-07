import { readHeader, readRows, num, round2 } from "./csv.js";
import type { ImportedFood, ImportReport } from "./types.js";

export type OffOptions = { minScans: number; max: number };

const REQUIRED = ["code", "product_name", "energy-kcal_100g", "proteins_100g", "carbohydrates_100g", "fat_100g"];
const LATIN = /^[\u0020-\u007E\u00A0-\u024F\u2019\u2013\u2014]+$/;

export type OffSkip = "noName" | "notLatin" | "fewScans" | "noNutrients" | "implausible";

// One Open Food Facts product (CSV column names) -> a food, or the reason it was left out.
// The importer and the live barcode lookup both use this, so they accept the same products.
export function parseOffRow(
  row: Record<string, string | undefined>,
  options: { minScans: number; latinOnly: boolean },
): { food: ImportedFood & { key: string }; skip?: undefined } | { food?: undefined; skip: OffSkip } {
  const code = (row.code ?? "").trim();
  const name = (row.product_name ?? "").replace(/\s+/g, " ").trim();
  if (!code || code.length > 40 || name.length < 2 || name.length > 200 || /^[\d\s.,-]+$/.test(name)) return { skip: "noName" };
  if (options.latinOnly && !LATIN.test(name)) return { skip: "notLatin" };
  const scans = num(row.unique_scans_n) ?? 0;
  if (scans < options.minScans) return { skip: "fewScans" };
  const kcal = num(row["energy-kcal_100g"]);
  const protein = num(row.proteins_100g);
  const carbs = num(row.carbohydrates_100g);
  const fat = num(row.fat_100g);
  if (kcal === null || protein === null || carbs === null || fat === null) return { skip: "noNutrients" };
  if (kcal < 0 || kcal > 950 || protein < 0 || carbs < 0 || fat < 0 || protein > 100 || carbs > 100 || fat > 100 || protein + carbs + fat > 105 || Math.abs(kcal - (4 * protein + 4 * carbs + 9 * fat)) > 0.3 * kcal + 30) {
    return { skip: "implausible" };
  }

  const sodiumG = num(row.sodium_100g);
  const saltG = num(row.salt_100g);
  const servingGrams = num(row.serving_quantity);
  const brand = (row.brands ?? "").split(",")[0]?.trim() || null;
  const categories = (row.categories_en ?? "").split(",").map((c) => c.trim()).filter(Boolean);
  const fiber = num(row.fiber_100g);
  const sugar = num(row.sugars_100g);
  const satFat = num(row["saturated-fat_100g"]);

  return {
    food: {
      key: `${name.toLowerCase()}|${(brand ?? "").toLowerCase()}`,
      source: "OPEN_FOOD_FACTS",
      sourceId: code,
      name,
      brand: brand ? brand.slice(0, 200) : null,
      category: categories.length ? categories[categories.length - 1].slice(0, 150) : null,
      isGeneric: false,
      popularity: Math.min(Math.round(scans), 1_000_000),
      kcal: round2(kcal),
      protein: round2(protein),
      carbs: round2(carbs),
      fat: round2(fat),
      fiber: fiber !== null && fiber >= 0 && fiber <= 100 ? round2(fiber) : null,
      sugar: sugar !== null && sugar >= 0 && sugar <= 100 ? round2(sugar) : null,
      satFat: satFat !== null && satFat >= 0 && satFat <= 100 ? round2(satFat) : null,
      sodiumMg: sodiumG !== null && sodiumG >= 0 && sodiumG <= 50 ? round2(sodiumG * 1000) : saltG !== null && saltG >= 0 && saltG <= 100 ? round2((saltG / 2.5) * 1000) : null,
      portions: servingGrams !== null && servingGrams > 0 && servingGrams <= 2000 ? [{ label: `1 serving (${round2(servingGrams)} g)`, grams: round2(servingGrams) }] : [],
    },
  };
}

// Open Food Facts packaged products, filtered to the complete, plausible and popular ones
export async function readOff(file: string, options: OffOptions): Promise<{ foods: ImportedFood[]; report: ImportReport }> {
  const header = await readHeader(file, "\t");
  const missing = REQUIRED.filter((column) => !header.includes(column));
  if (missing.length > 0) {
    throw new Error(`This does not look like the Open Food Facts CSV export. Missing columns: ${missing.join(", ")}. Use en.openfoodfacts.org.products.csv.gz from world.openfoodfacts.org/data.`);
  }

  const lines: string[] = [];
  let seen = 0;
  const counts = { noName: 0, notLatin: 0, noNutrients: 0, implausible: 0, fewScans: 0, duplicate: 0 };
  let kept: (ImportedFood & { key: string })[] = [];

  for await (const row of readRows(file, { delimiter: "\t", quote: false })) {
    seen += 1;
    const parsed = parseOffRow(row, { minScans: options.minScans, latinOnly: true });
    if (!parsed.food) {
      counts[parsed.skip] += 1;
      continue;
    }
    kept.push(parsed.food);

    // keep memory bounded: when the list gets big, drop the least popular half beyond the cap
    if (kept.length > options.max * 2) {
      kept.sort((a, b) => b.popularity - a.popularity);
      kept = kept.slice(0, options.max);
    }
  }

  // one row per (name, brand): keep the most scanned
  kept.sort((a, b) => b.popularity - a.popularity);
  const unique = new Map<string, ImportedFood & { key: string }>();
  for (const food of kept) {
    if (unique.has(food.key)) counts.duplicate += 1;
    else unique.set(food.key, food);
  }
  const foods = [...unique.values()].slice(0, options.max).map(({ key: _key, ...food }) => food);

  lines.push(`rows read: ${seen}`);
  lines.push(`dropped - no/invalid name: ${counts.noName}, non-Latin name: ${counts.notLatin}, scanned fewer than ${options.minScans} times: ${counts.fewScans}`);
  lines.push(`dropped - missing nutrients: ${counts.noNutrients}, implausible values: ${counts.implausible}, duplicates: ${counts.duplicate}`);
  lines.push(`imported (cap ${options.max}): ${foods.length}`);
  lines.push(`examples: ${foods.slice(0, 5).map((f) => `${f.name}${f.brand ? ` (${f.brand})` : ""}`).join(" | ")}`);
  return { foods, report: { title: "Open Food Facts", lines } };
}