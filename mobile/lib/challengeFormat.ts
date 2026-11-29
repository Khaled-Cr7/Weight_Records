import type { ChallengeMetric } from '@/services/types/challenge';
import { formatDuration, formatKg } from './workoutFormat';

export const METRICS: { key: ChallengeMetric; title: string; hint: string; icon: 'barbell-outline' | 'flame-outline' | 'layers-outline' | 'time-outline' }[] = [
  { key: 'WORKOUTS', title: 'Most workouts', hint: 'Number of finished workouts', icon: 'barbell-outline' },
  { key: 'VOLUME', title: 'Most weight lifted', hint: 'Weight x reps of all working sets', icon: 'flame-outline' },
  { key: 'SETS', title: 'Most sets', hint: 'Completed sets (warm-ups do not count)', icon: 'layers-outline' },
  { key: 'DURATION', title: 'Most time training', hint: 'Total workout time', icon: 'time-outline' },
];

export function metricTitle(metric: ChallengeMetric): string {
  return METRICS.find((m) => m.key === metric)?.title ?? metric;
}

export function formatScore(metric: ChallengeMetric, value: number): string {
  switch (metric) {
    case 'WORKOUTS':
      return `${value} ${value === 1 ? 'workout' : 'workouts'}`;
    case 'SETS':
      return `${value} ${value === 1 ? 'set' : 'sets'}`;
    case 'VOLUME':
      return formatKg(value);
    case 'DURATION':
      return value === 0 ? '0m' : formatDuration(value);
  }
}

// "3d 4h left", "5h 10m left", "12m left" or "Ended"
export function timeLeft(endAt: string, now = Date.now()): string {
  const ms = new Date(endAt).getTime() - now;
  if (ms <= 0) return 'Ended';
  const minutes = Math.floor(ms / 60000);
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${Math.max(1, m)}m left`;
}

export function ordinal(rank: number): string {
  const v = rank % 100;
  const suffix = v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[rank % 10] ?? 'th';
  return `${rank}${suffix}`;
}