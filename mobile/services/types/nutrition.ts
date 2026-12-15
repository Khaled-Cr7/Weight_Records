export type Meal = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACKS';

export interface NutritionGoal {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface GoalResponse {
  goal: NutritionGoal;
  isDefault: boolean; // true until the user saves their own goal (2000 kcal starting point)
}

export interface Totals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodiumMg: number;
}

export interface DiaryEntry {
  id: string;
  date: string;
  meal: Meal;
  kind: 'FOOD' | 'CUSTOM' | 'MANUAL';
  foodId: string | null;
  customFoodId: string | null;
  name: string;
  brand: string | null;
  grams: number | null;
  servings: number | null;
  portionLabel: string | null;
  amountLabel: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  sodiumMg: number | null;
  createdAt: string;
}

export interface MealGroup {
  meal: Meal;
  totals: Totals;
  entries: DiaryEntry[];
}

export interface DayData {
  date: string;
  goal: NutritionGoal;
  isDefault: boolean;
  meals: MealGroup[];
  totals: Totals;
  remaining: { kcal: number; protein: number; carbs: number; fat: number };
}

export interface ManualEntryInput {
  date: string;
  meal: Meal;
  name: string;
  kcal: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface EntryUpdate {
  meal?: Meal;
  grams?: number;
  servings?: number;
  name?: string;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

// ---- Food database ----

export interface FoodNutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  satFat: number | null;
  sodiumMg: number | null;
}

export interface FoodItem {
  kind: 'FOOD';
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  source: string;
  isGeneric: boolean;
  per100g: FoodNutrients;
  defaultPortion: { label: string; grams: number } | null;
}

export interface FoodDetail extends FoodItem {
  portions: { label: string; grams: number }[];
}

export interface CustomItem {
  kind: 'CUSTOM';
  id: string;
  name: string;
  brand: string | null;
  servingLabel: string;
  servingGrams: number | null;
  perServing: { kcal: number; protein: number; carbs: number; fat: number; fiber: number | null; sugar: number | null; sodiumMg: number | null };
}

export type AnyFood = FoodItem | CustomItem;

export interface SearchResult {
  custom: CustomItem[];
  foods: FoodItem[];
  hasMore: boolean;
}

export interface RecentItem {
  food: AnyFood;
  last: { grams: number | null; servings: number | null; portionLabel: string | null };
}

export interface CustomFoodInput {
  name: string;
  brand?: string | null;
  servingLabel?: string;
  servingGrams?: number | null;
  kcal: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number | null;
  sugar?: number | null;
  sodiumMg?: number | null;
}

export interface LogFoodInput {
  date: string;
  meal: Meal;
  foodId?: string;
  customFoodId?: string;
  grams?: number;
  portionLabel?: string;
  servings?: number;
}

// ---- Weekly summary ----

export interface SummaryDay {
  date: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  entries: number;
}

export interface RangeSummary {
  goal: NutritionGoal;
  isDefault: boolean;
  days: SummaryDay[];
}

// ---- AI text logging ----

export interface AiAmount {
  grams: number;
  quantity: number;
  unit: string | null;
  portionLabel: string | null;
  servings: number | null;
  basis: 'grams' | 'portion' | 'staple' | 'estimate';
  estimated: boolean; // true = a guess the person should check
  assumedQuantity: boolean; // true = no amount was given
  note: string | null;
}

export interface AiNutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface AiLogBody {
  foodId?: string;
  customFoodId?: string;
  grams?: number;
  portionLabel?: string;
  servings?: number;
}

export interface AiResolved {
  food: AnyFood;
  amount: AiAmount;
  nutrients: AiNutrients;
  log: AiLogBody;
}

export interface AiItem {
  raw: string;
  phrase: string;
  states: string[];
  quantity: number | null;
  unit: string | null;
  key: string;
  reason: 'history' | 'custom' | 'staple' | 'match' | null;
  fit?: 'same' | 'close' | 'none' | null; // what the AI model said about the match (null = not checked)
  matched: boolean;
  needsCheck: boolean;
  warning?: string | null; // e.g. a very large amount
  food: AnyFood | null;
  amount: AiAmount | null;
  nutrients: AiNutrients | null;
  log: AiLogBody | null;
  alternatives: AnyFood[];
}

export interface AiParseResult {
  meal: Meal | null;
  items: AiItem[];
  truncated?: boolean;
  parser?: 'rules' | 'model'; // how the sentence was read
  checked?: boolean; // the AI model checked the food matches
}

// ---- AI questions and suggestions ----

export interface AiAskRow {
  label: string;
  value: string;
  sub?: string;
}

export interface AiFoodLine {
  raw: string;
  matched: boolean;
  name: string | null;
  amountText: string | null;
  nutrients: AiNutrients | null;
  estimated: boolean;
  assumed: boolean;
  food: AnyFood | null;
  log: AiLogBody | null;
}

export interface AiSuggestedItem {
  name: string;
  foodName: string;
  amountText: string;
  nutrients: AiNutrients;
  log: AiLogBody;
  estimated: boolean;
}

export interface AiSuggestion {
  title: string;
  kind: 'usual' | 'meal' | 'single';
  nutrients: AiNutrients;
  why: string[];
  meal: Meal;
  items: AiSuggestedItem[];
}

export type AiIntent = 'total' | 'remaining' | 'goal' | 'history' | 'top' | 'food_info' | 'fits' | 'suggest' | 'help' | 'unknown';

export interface AiAnswer {
  intent: AiIntent;
  via: 'rules' | 'model';
  date: string;
  meal: Meal | null;
  text: string;
  rows: AiAskRow[];
  note: string | null;
  foods?: AiFoodLine[];
  suggestions?: AiSuggestion[];
  follow: string[];
}