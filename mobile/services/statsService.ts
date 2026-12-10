import { apiGet } from '@/lib/api';

// Shapes returned by /api/stats (see server/src/routes/stats.ts). All weights in kg.

export interface NextRoutine {
  routineId: string;
  name: string;
  imageKey: string | null;
  program: { id: string; name: string } | null;
  reason: string;
  exerciseCount: number;
  setCount: number;
  minutes: number;
  muscles: string[];
}

export interface HomeStats {
  totalWorkouts: number;
  week: { count: number; goal: number; days: boolean[]; todayIndex: number };
  weekStreak: number;
  next: NextRoutine | null;
  lastWorkout: { id: string; name: string; date: string; durationSeconds: number | null; setCount: number; volumeKg: number } | null;
}

export interface WeekStats {
  start: string; // Monday, YYYY-MM-DD
  workouts: number;
  volumeKg: number;
  sets: number;
  seconds: number;
}

export interface ProgressStats {
  totals: { workouts: number; seconds: number; sets: number; reps: number; volumeKg: number; since: string | null };
  weeks: WeekStats[];
  muscles: { muscle: string; sets: number }[];
  exercises: { id: string; name: string; bodyOnly: boolean; sessions: number }[];
}

// Minutes to add to UTC to get the phone's local time
const tz = () => -new Date().getTimezoneOffset();

export const StatsService = {
  home: (): Promise<HomeStats> => apiGet<HomeStats>('/api/stats/home', { tz: tz() }),
  progress: (weeks = 12): Promise<ProgressStats> => apiGet<ProgressStats>('/api/stats/progress', { tz: tz(), weeks }),
};
