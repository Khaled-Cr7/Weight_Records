import type { PublicUser } from './social';
import type { LeaderboardRow } from './challenge';

export type BoardMetric = 'VOLUME' | 'WORKOUTS' | 'SETS' | 'REPS' | 'DURATION' | 'DAYS' | 'WEEK_STREAK' | 'HEAVIEST' | 'ONE_RM' | 'MAX_REPS';
export type BoardPeriod = 'WEEK' | 'MONTH' | 'D30' | 'ALL';

export interface FriendsBoard {
  metric: BoardMetric;
  period: BoardPeriod;
  exercise: { id: string; name: string } | null;
  muscle: string | null;
  rows: LeaderboardRow[];
  me: LeaderboardRow | null;
  total: number;
}

export interface FeaturedExercise {
  id: string;
  label: string;
}

export type { PublicUser };