export type ImportedPortion = { label: string; grams: number };

export type ImportedFood = {
  source: "USDA_FOUNDATION" | "USDA_SR_LEGACY" | "USDA_FNDDS" | "OPEN_FOOD_FACTS";
  sourceId: string;
  name: string;
  brand: string | null;
  category: string | null;
  isGeneric: boolean;
  popularity: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  satFat: number | null;
  sodiumMg: number | null;
  portions: ImportedPortion[];
};

// What an importer found, for the printed report
export type ImportReport = {
  title: string;
  lines: string[];
};