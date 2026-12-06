import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api';
import type { DayData, DiaryEntry, EntryUpdate, ManualEntryInput, Meal, NutritionGoal } from './types/nutrition';

export const NutritionService = {
  day: (date: string): Promise<DayData> => apiGet<DayData>('/api/nutrition/day', { date }),
  getGoal: async (): Promise<NutritionGoal | null> => (await apiGet<{ goal: NutritionGoal | null }>('/api/nutrition/goals')).goal,
  saveGoal: async (goal: NutritionGoal): Promise<NutritionGoal | null> =>
    (await apiPut<{ goal: NutritionGoal | null }>('/api/nutrition/goals', goal)).goal,
  addManual: (input: ManualEntryInput): Promise<DiaryEntry> => apiPost<DiaryEntry>('/api/nutrition/logs', input),
  update: (id: string, input: EntryUpdate): Promise<DiaryEntry> => apiPut<DiaryEntry>(`/api/nutrition/logs/${id}`, input),
  remove: (id: string): Promise<{ ok: true }> => apiDelete<{ ok: true }>(`/api/nutrition/logs/${id}`),
  copy: (input: { fromDate: string; toDate: string; fromMeal?: Meal; toMeal?: Meal }): Promise<{ copied: number }> =>
    apiPost<{ copied: number }>('/api/nutrition/copy', input),
};