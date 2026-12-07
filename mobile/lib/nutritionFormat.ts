import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import type { Meal } from '@/services/types/nutrition';

type IconName = ComponentProps<typeof Ionicons>['name'];

export const MEALS: Meal[] = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACKS'];

export const MEAL_INFO: Record<Meal, { label: string; icon: IconName }> = {
  BREAKFAST: { label: 'Breakfast', icon: 'sunny-outline' },
  LUNCH: { label: 'Lunch', icon: 'restaurant-outline' },
  DINNER: { label: 'Dinner', icon: 'moon-outline' },
  SNACKS: { label: 'Snacks', icon: 'cafe-outline' },
};

export const MACRO_COLORS = { protein: '#5BD6A0', carbs: '#8CB5EC', fat: '#E8B86B', kcal: '#719AD1', over: '#F2A0A0' };

const pad = (n: number) => String(n).padStart(2, '0');

// The phone's own calendar day as YYYY-MM-DD (the server stores days exactly as sent)
export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + delta));
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayLabel(day: string): string {
  if (day === localDay()) return 'Today';
  if (day === shiftDay(localDay(), -1)) return 'Yesterday';
  if (day === shiftDay(localDay(), 1)) return 'Tomorrow';
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${WEEKDAYS[date.getDay()]}, ${d} ${MONTHS[m - 1]}`;
}

// 1234.56 -> "1,235"
export function fmtKcal(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 12.34 -> "12.3", 12 -> "12"
export function fmtG(value: number): string {
  return String(Math.round(value * 10) / 10);
}

export function parseNumber(text: string): number | null {
  const value = parseFloat(text.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

// 30% protein, 25% fat, the rest carbs (same split the server uses for the 2000 kcal starting goal)
export function suggestMacros(calories: number): { protein: number; carbs: number; fat: number } {
  const protein = Math.round((calories * 0.3) / 4);
  const fat = Math.round((calories * 0.25) / 9);
  const carbs = carbsFromRemaining(calories, protein, fat);
  return { protein, carbs, fat };
}

// Whatever calories are left after protein (4 kcal/g) and fat (9 kcal/g), as grams of carbs (4 kcal/g)
export function carbsFromRemaining(calories: number, protein: number, fat: number): number {
  return Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
}

// "2026-12-07" -> "7 Dec"
export function shortDate(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

// The Monday of the week that contains this day
export function mondayOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return shiftDay(day, -((new Date(y, m - 1, d).getDay() + 6) % 7));
}

export const SOURCE_NAMES: Record<string, string> = {
  USDA_FOUNDATION: 'USDA FoodData Central',
  USDA_SR_LEGACY: 'USDA FoodData Central',
  USDA_FNDDS: 'USDA FoodData Central',
  OPEN_FOOD_FACTS: 'Open Food Facts',
};