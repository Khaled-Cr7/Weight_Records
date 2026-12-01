import { existsSync } from "node:fs";
import path from "node:path";
import { num, readRows, round2 } from "./csv.js";
import type { ImportedFood, ImportedPortion, ImportReport } from "./types.js";

export type UsdaType = "foundation" | "sr" | "fndds";

const TYPES: Record<UsdaType, { dataType: string; source: ImportedFood["source"] }> = {
  foundation: { dataType: "foundation_food", source: "USDA_FOUNDATION" },
  sr: { dataType: "sr_legacy_food", source: "USDA_SR_LEGACY" },
  fndds: { dataType: "survey_fndds_food", source: "USDA_FNDDS" },
};

// USDA nutrient ids (the first one that has a value wins)
const NUTRIENTS = {
  kcal: [1008, 2047, 2048],
  protein: [1003],
  fat: [1004, 1085],
  carbs: [1005, 1050],
  fiber: [1079],
  sugar: [2000, 1063],
  satFat: [1258],
  sodiumMg: [1093],
} as const;
type Key = keyof typeof NUTRIENTS;
const WANTED = new Map<number, Key>();
for (const key of Object.keys(NUTRIENTS) as Key[]) for (const id of NUTRIENTS[key]) WANTED.set(id, key);

// FNDDS files label nutrients with the older USDA nutrient numbers instead of ids
const NBR_TO_ID = new Map<number, number>([
  [208, 1008], [203, 1003], [204, 1004], [205, 1005], [291, 1079], [269, 2000], [606, 1258], [307, 1093],
]);

// Categories whose items are brands / restaurant meals rather than basic foods
const DEMOTED = /^(fast foods|restaurant foods|baby foods|meals, entrees, and side dishes)/i;

export function cleanName(raw: string): string {
  return raw
    .replace(/\s*\(Includes foods for USDA's Food Distribution Program\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

// "1 cup, chopped" / "1 medium" / "1 slice" from the several ways USDA writes a portion
export function portionLabel(row: { amount: number | null; unit: string; description: string; modifier: string }): string | null {
  const unit = row.unit.trim();
  const undetermined = unit === "" || /^undetermined$/i.test(unit);
  const description = row.description.trim();
  const modifier = row.modifier.trim();
  const amount = row.amount ?? 1;
  const amountText = Number.isInteger(amount) ? String(amount) : String(round2(amount));
  let label: string;
  if (description && !/quantity not specified/i.test(description)) {
    label = description; // FNDDS: "1 cup", "1 slice (3 oz)"
    if (modifier && !description.toLowerCase().includes(modifier.toLowerCase()) && !/^\d+$/.test(modifier)) label += `, ${modifier}`;
  } else if (undetermined) {
    if (!modifier || /^\d+$/.test(modifier)) return null;
    label = `${amountText} ${modifier}`; // SR Legacy: amount 1 + modifier "cup, chopped"
  } else {
    label = `${amountText} ${unit}${modifier && !/^\d+$/.test(modifier) ? `, ${modifier}` : ""}`;
  }
  label = label.replace(/\s+/g, " ").trim();
  return label.length > 0 && label.length <= 150 ? label : null;
}

function need(dir: string, file: string): string {
  const full = path.join(dir, file);
  if (!existsSync(full)) throw new Error(`Missing ${file} in ${dir}. Point --dir at the folder you unzipped from FoodData Central.`);
  return full;
}

export async function readUsda(dir: string, type: UsdaType): Promise<{ foods: ImportedFood[]; report: ImportReport }> {
  const { dataType, source } = TYPES[type];
  const lines: string[] = [];

  // 1. The foods of this type
  const foods = new Map<string, { name: string; categoryId: string }>();
  for await (const row of readRows(need(dir, "food.csv"))) {
    if (row.data_type !== dataType) continue;
    const name = cleanName(row.description ?? "");
    if (name && row.fdc_id) foods.set(row.fdc_id, { name, categoryId: row.food_category_id ?? "" });
  }
  lines.push(`foods of type ${dataType}: ${foods.size}`);
  if (foods.size === 0) throw new Error(`No rows with data_type "${dataType}" in food.csv. Did you pick the right --type for this folder?`);

  // 2. Category names (optional, a failure here is not fatal)
  const categories = new Map<string, string>();
  try {
    if (type === "fndds") {
      const codeOfFood = new Map<string, string>();
      const file = path.join(dir, "survey_fndds_food.csv");
      if (existsSync(file)) {
        for await (const row of readRows(file)) codeOfFood.set(row.fdc_id, row.wweia_category_code ?? row.wweia_category_number ?? row.wweia_food_category ?? "");
      }
      const names = new Map<string, string>();
      const catFile = path.join(dir, "wweia_food_category.csv");
      if (existsSync(catFile)) {
        for await (const row of readRows(catFile)) {
          const code = row.wweia_food_category_code ?? row.wweia_food_category_id ?? row.wweia_food_category_number ?? row.code ?? "";
          names.set(code, row.wweia_food_category_description ?? row.description ?? "");
        }
      }
      for (const [fdcId, code] of codeOfFood) if (names.get(code)) categories.set(fdcId, names.get(code) as string);
    } else {
      const catNames = new Map<string, string>();
      const catFile = path.join(dir, "food_category.csv");
      if (existsSync(catFile)) for await (const row of readRows(catFile)) catNames.set(row.id, row.description ?? "");
      for (const [fdcId, f] of foods) if (catNames.get(f.categoryId)) categories.set(fdcId, catNames.get(f.categoryId) as string);
    }
  } catch (error) {
    lines.push(`categories skipped: ${(error as Error).message}`);
  }

  // 3. Nutrients (per 100 g)
  const values = new Map<string, Partial<Record<Key, { id: number; amount: number }>>>();
  for await (const row of readRows(need(dir, "food_nutrient.csv"))) {
    const nid = Number(row.nutrient_id);
    const id = NBR_TO_ID.get(nid) ?? nid;
    const key = WANTED.get(id);
    if (!key || !foods.has(row.fdc_id)) continue;
    const amount = num(row.amount);
    if (amount === null) continue;
    const slot = values.get(row.fdc_id) ?? {};
    const current = slot[key];
    // keep the value from the highest-priority nutrient id
    if (!current || NUTRIENTS[key].indexOf(id as never) < NUTRIENTS[key].indexOf(current.id as never)) slot[key] = { id, amount };
    values.set(row.fdc_id, slot);
  }

  // 4. Portions
  const units = new Map<string, string>();
  const unitFile = path.join(dir, "measure_unit.csv");
  if (existsSync(unitFile)) for await (const row of readRows(unitFile)) units.set(row.id, row.name ?? "");
  const portions = new Map<string, ImportedPortion[]>();
  const portionFile = path.join(dir, "food_portion.csv");
  if (existsSync(portionFile)) {
    const rows: { fdcId: string; seq: number; label: string; grams: number }[] = [];
    for await (const row of readRows(portionFile)) {
      if (!foods.has(row.fdc_id)) continue;
      const grams = num(row.gram_weight);
      if (grams === null || grams <= 0 || grams > 5000) continue;
      const label = portionLabel({
        amount: num(row.amount),
        unit: units.get(row.measure_unit_id) ?? "",
        description: row.portion_description ?? "",
        modifier: row.modifier ?? "",
      });
      if (!label) continue;
      rows.push({ fdcId: row.fdc_id, seq: num(row.seq_num) ?? 999, label, grams: round2(grams) });
    }
    rows.sort((a, b) => a.seq - b.seq);
    for (const r of rows) {
      const list = portions.get(r.fdcId) ?? [];
      if (!list.some((p) => p.label.toLowerCase() === r.label.toLowerCase())) list.push({ label: r.label, grams: r.grams });
      portions.set(r.fdcId, list.slice(0, 12));
    }
  }

  // 5. Build the foods
  const result: ImportedFood[] = [];
  let noEnergy = 0;
  let inconsistent = 0;
  let missingMacros = 0;
  for (const [fdcId, f] of foods) {
    const v = values.get(fdcId);
    const kcal = v?.kcal?.amount;
    if (kcal === undefined || kcal < 0 || kcal > 950) {
      noEnergy += 1;
      continue;
    }
    if (!v?.protein || !v?.fat || !v?.carbs) missingMacros += 1;
    const protein = v?.protein?.amount ?? 0;
    const fat = v?.fat?.amount ?? 0;
    const carbs = v?.carbs?.amount ?? 0;
    if (Math.abs(kcal - (4 * protein + 4 * carbs + 9 * fat)) > 0.35 * kcal + 30) inconsistent += 1;
    const category = categories.get(fdcId) ?? null;
    result.push({
      source,
      sourceId: fdcId,
      name: f.name.slice(0, 300),
      brand: null,
      category: category ? category.slice(0, 150) : null,
      isGeneric: !(category && DEMOTED.test(category)),
      popularity: 0,
      kcal: round2(kcal),
      protein: round2(protein),
      carbs: round2(carbs),
      fat: round2(fat),
      fiber: v?.fiber ? round2(v.fiber.amount) : null,
      sugar: v?.sugar ? round2(v.sugar.amount) : null,
      satFat: v?.satFat ? round2(v.satFat.amount) : null,
      sodiumMg: v?.sodiumMg ? round2(v.sodiumMg.amount) : null,
      portions: portions.get(fdcId) ?? [],
    });
  }
  lines.push(`imported: ${result.length}`);
  lines.push(`skipped (no usable energy value): ${noEnergy}`);
  lines.push(`kept but with a missing protein/carb/fat value (set to 0): ${missingMacros}`);
  lines.push(`kept but calories do not match the macros (check): ${inconsistent}`);
  lines.push(`with at least one portion: ${result.filter((r) => r.portions.length > 0).length}`);
  lines.push(`examples: ${result.slice(0, 5).map((r) => r.name).join(" | ")}`);
  return { foods: result, report: { title: `USDA ${type}`, lines } };
}