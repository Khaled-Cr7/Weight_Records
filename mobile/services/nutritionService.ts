import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api';
import type { AnyFood, DayData, GoalResponse, RangeSummary, DiaryEntry, EntryUpdate, LogFoodInput, ManualEntryInput, Meal, NutritionGoal, RecentItem } from './types/nutrition';

export const NutritionService = {
  day: (date: string): Promise<DayData> => apiGet<DayData>('/api/nutrition/day', { date }),
  summary: (from: string, to: string): Promise<RangeSummary> => apiGet<RangeSummary>('/api/nutrition/summary', { from, to }),
  getGoal: (): Promise<GoalResponse> => apiGet<GoalResponse>('/api/nutrition/goals'),
  saveGoal: (goal: NutritionGoal): Promise<GoalResponse> => apiPut<GoalResponse>('/api/nutrition/goals', goal),
  addManual: (input: ManualEntryInput): Promise<DiaryEntry> => apiPost<DiaryEntry>('/api/nutrition/logs', input),
  logFood: (input: LogFoodInput): Promise<DiaryEntry> => apiPost<DiaryEntry>('/api/nutrition/logs', input),
  recents: async (): Promise<RecentItem[]> => (await apiGet<{ items: RecentItem[] }>('/api/nutrition/recents')).items,
  favorites: async (): Promise<AnyFood[]> => (await apiGet<{ items: AnyFood[] }>('/api/nutrition/favorites')).items,
  addFavorite: (food: { foodId?: string; customFoodId?: string }): Promise<{ ok: true }> => apiPost<{ ok: true }>('/api/nutrition/favorites', food),
  removeFavorite: (id: string): Promise<{ ok: true }> => apiDelete<{ ok: true }>(`/api/nutrition/favorites/${id}`),
  update: (id: string, input: EntryUpdate): Promise<DiaryEntry> => apiPut<DiaryEntry>(`/api/nutrition/logs/${id}`, input),
  remove: (id: string): Promise<{ ok: true }> => apiDelete<{ ok: true }>(`/api/nutrition/logs/${id}`),
  copy: (input: { fromDate: string; toDate: string; fromMeal?: Meal; toMeal?: Meal }): Promise<{ copied: number }> =>
    apiPost<{ copied: number }>('/api/nutrition/copy', input),
};