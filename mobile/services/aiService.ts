import { apiPost } from '@/lib/api';
import type { AiAnswer, AiParseResult, AiResolved, Meal } from './types/nutrition';

export const AiService = {
  parse: (text: string): Promise<AiParseResult> => apiPost<AiParseResult>('/api/ai/parse', { text }),
  resolve: (input: { foodId?: string; customFoodId?: string; quantity: number | null; unit: string | null; phrase: string }): Promise<AiResolved> =>
    apiPost<AiResolved>('/api/ai/resolve', input),
  ask: (question: string, today: string, meal?: Meal | null): Promise<AiAnswer> => apiPost<AiAnswer>('/api/ai/ask', { question, today, meal: meal ?? null }),
  saveChoices: (choices: { key: string; foodId?: string; customFoodId?: string }[]): Promise<{ saved: number }> =>
    apiPost<{ saved: number }>('/api/ai/choices', { choices }),
};