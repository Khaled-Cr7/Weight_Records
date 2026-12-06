export type Meal = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACKS';

export interface NutritionGoal {
  calories: number;
  protein: number;
  carbs: number | null;
  fat: number | null;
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
  goal: NutritionGoal | null;
  meals: MealGroup[];
  totals: Totals;
  remaining: { kcal: number; protein: number; carbs: number | null; fat: number | null } | null;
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