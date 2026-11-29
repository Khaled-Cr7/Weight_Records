import type { WorkoutExercise } from '@/services/types/workout';

export const round2 = (value: number) => Math.round(value * 100) / 100;

// '' -> null (empty), a valid number -> number, anything else -> 'bad'
export function parseWeight(text: string): number | null | 'bad' {
  const value = text.trim().replace(',', '.');
  if (value === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return 'bad';
  return Number(value);
}

export function parseReps(text: string): number | null | 'bad' {
  const value = text.trim();
  if (value === '') return null;
  if (!/^\d{1,3}$/.test(value) || Number(value) < 1) return 'bad';
  return Number(value);
}

// Bodyweight exercises hide the weight box unless the user adds weight
export function weightShown(exercise: WorkoutExercise, override: boolean | undefined): boolean {
  if (override !== undefined) return override;
  if (exercise.exercise.equipment !== 'body only') return true;
  return exercise.sets.some((set) => (set.weightKg ?? 0) > 0 || (set.previous?.weightKg ?? 0) > 0);
}