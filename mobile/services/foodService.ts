import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api';
import type { CustomFoodInput, CustomItem, FoodDetail, SearchResult } from './types/nutrition';

export const FoodService = {
  search: (q: string, offset = 0): Promise<SearchResult> => apiGet<SearchResult>('/api/foods/search', { q, offset, limit: 25 }),
  detail: (id: string): Promise<FoodDetail> => apiGet<FoodDetail>(`/api/foods/${id}`),
  barcode: (code: string): Promise<FoodDetail> => apiGet<FoodDetail>(`/api/foods/barcode/${encodeURIComponent(code)}`),
  customList: async (): Promise<CustomItem[]> => (await apiGet<{ items: CustomItem[] }>('/api/foods/custom')).items,
  customCreate: (input: CustomFoodInput): Promise<CustomItem> => apiPost<CustomItem>('/api/foods/custom', input),
  customUpdate: (id: string, input: CustomFoodInput): Promise<CustomItem> => apiPut<CustomItem>(`/api/foods/custom/${id}`, input),
  customRemove: (id: string): Promise<{ ok: true }> => apiDelete<{ ok: true }>(`/api/foods/custom/${id}`),
};