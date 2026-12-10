import { useAuth } from '@/store/auth';

// Weights are always stored in kg. The app shows and reads them in the unit picked in Settings.
export type WeightUnit = 'KG' | 'LB';

export const LB_PER_KG = 2.2046226218;

// The current unit, for plain functions (screens call useWeightUnit so they redraw when it changes)
export const getUnit = (): WeightUnit => useAuth.getState().user?.settings?.weightUnit ?? 'KG';

export function useWeightUnit(): WeightUnit {
  return useAuth((state) => state.user?.settings?.weightUnit ?? 'KG');
}

export const unitLabel = (unit: WeightUnit = getUnit()) => (unit === 'LB' ? 'lb' : 'kg');

// What the + and - buttons add
export const weightStep = (unit: WeightUnit = getUnit()) => (unit === 'LB' ? 5 : 2.5);

// kg -> the number shown (lb to 0.1, kg to 0.01)
export function toDisplay(kg: number, unit: WeightUnit = getUnit()): number {
  return unit === 'LB' ? Math.round(kg * LB_PER_KG * 10) / 10 : Math.round(kg * 100) / 100;
}

// A number the user typed -> kg (2 decimals, like the database)
export function toKg(value: number, unit: WeightUnit = getUnit()): number {
  return unit === 'LB' ? Math.round((value / LB_PER_KG) * 100) / 100 : Math.round(value * 100) / 100;
}

// Text for a weight box
export const weightInputText = (kg: number | null, unit: WeightUnit = getUnit()) => (kg === null ? '' : String(toDisplay(kg, unit)));

// True when two kg values show as the same number (so an untouched box is not saved again)
export const sameWeight = (a: number | null, b: number | null, unit: WeightUnit = getUnit()) =>
  a === null || b === null ? a === b : toDisplay(a, unit) === toDisplay(b, unit);

// 1200 -> "1,200 kg" (or "2,645.5 lb")
export function formatWeight(kg: number, unit: WeightUnit = getUnit()): string {
  const value = toDisplay(kg, unit);
  return `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} ${unitLabel(unit)}`;
}
