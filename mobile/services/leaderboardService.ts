import { apiGet, apiPut } from '@/lib/api';
import type { BoardMetric, BoardPeriod, FeaturedExercise, FriendsBoard } from './types/leaderboard';

export const LeaderboardService = {
  get: (q: { metric: BoardMetric; period: BoardPeriod; exerciseId?: string; muscle?: string }): Promise<FriendsBoard> => {
    const p = new URLSearchParams({ metric: q.metric, period: q.period, tz: String(-new Date().getTimezoneOffset()) });
    if (q.exerciseId) p.set('exerciseId', q.exerciseId);
    if (q.muscle) p.set('muscle', q.muscle);
    return apiGet<FriendsBoard>(`/api/leaderboard?${p.toString()}`);
  },
  featured: async (): Promise<FeaturedExercise[]> => (await apiGet<{ items: FeaturedExercise[] }>('/api/leaderboard/featured')).items,
  getPrivacy: async (): Promise<boolean> => (await apiGet<{ visible: boolean }>('/api/leaderboard/privacy')).visible,
  setPrivacy: async (visible: boolean): Promise<boolean> => (await apiPut<{ visible: boolean }>('/api/leaderboard/privacy', { visible })).visible,
};