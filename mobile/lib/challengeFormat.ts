import type { ChallengeKind, ChallengeMetric, LiftMeasure } from '@/services/types/challenge';

type IconName = 'flag' | 'flame' | 'barbell' | 'trophy' | 'rocket' | 'people' | 'time' | 'layers' | 'repeat' | 'speedometer' | 'fitness';

// One look per kind of challenge: a colour pair for gradients, an icon and the words
export const KINDS: Record<
  ChallengeKind,
  { title: string; tagline: string; explain: string; icon: IconName; colors: [string, string]; accent: string }
> = {
  RACE: {
    title: 'Race',
    tagline: 'Most wins in a set time',
    explain: 'Everyone trains as usual. When time is up, the highest total wins.',
    icon: 'flag',
    colors: ['#1B4A8A', '#3F7FD4'],
    accent: '#6FA8F5',
  },
  STREAK: {
    title: 'Streak',
    tagline: 'Stay consistent or you are out',
    explain: 'Hit your training days every week. Miss a week and you lose a life. No lives left and you are out. Last one standing wins.',
    icon: 'flame',
    colors: ['#A8431A', '#F08A3C'],
    accent: '#FFA95C',
  },
  FIRST_TO_LIFT: {
    title: 'First to lift',
    tagline: 'Who hits the weight first',
    explain: 'Pick an exercise and a weight. After a workout the app asks you to confirm the lift. The first confirmed lift wins.',
    icon: 'barbell',
    colors: ['#52268F', '#9B5DE5'],
    accent: '#C29BFF',
  },
  BEST_LIFT: {
    title: 'Best lift',
    tagline: 'Highest lift by the deadline',
    explain: 'Compete on one exercise. Confirm your best lifts after workouts. The best confirmed lift at the deadline wins.',
    icon: 'trophy',
    colors: ['#8F6410', '#E3B33A'],
    accent: '#F5D26B',
  },
  TARGET_RACE: {
    title: 'Race to a target',
    tagline: 'First to the number wins',
    explain: 'Set a target, like 20 workouts or 50,000 kg. The first person to reach it wins.',
    icon: 'rocket',
    colors: ['#0C6E52', '#30C08F'],
    accent: '#6BE3B6',
  },
  TEAM_GOAL: {
    title: 'Team goal',
    tagline: 'Everyone adds to one goal',
    explain: 'Work together towards a shared goal. Each person is shown with their share.',
    icon: 'people',
    colors: ['#97265A', '#E4609A'],
    accent: '#FF93BF',
  },
};

export const KIND_ORDER: ChallengeKind[] = ['RACE', 'STREAK', 'FIRST_TO_LIFT', 'BEST_LIFT', 'TARGET_RACE', 'TEAM_GOAL'];

export const METRICS: { key: ChallengeMetric; title: string; unit: string; hint: string; icon: IconName }[] = [
  { key: 'WORKOUTS', title: 'Workouts', unit: 'workouts', hint: 'Number of finished workouts', icon: 'fitness' },
  { key: 'VOLUME', title: 'Weight lifted', unit: 'kg', hint: 'Weight x reps of working sets', icon: 'speedometer' },
  { key: 'SETS', title: 'Sets', unit: 'sets', hint: 'Completed sets (no warm-ups)', icon: 'layers' },
  { key: 'REPS', title: 'Reps', unit: 'reps', hint: 'Total reps of working sets', icon: 'repeat' },
  { key: 'DURATION', title: 'Time', unit: 'minutes', hint: 'Total time training', icon: 'time' },
];

export const MEASURES: { key: LiftMeasure; title: string; hint: string }[] = [
  { key: 'HEAVIEST', title: 'Heaviest weight', hint: 'The most weight on a single set' },
  { key: 'ONE_RM', title: 'Best estimated 1RM', hint: 'Your estimated max for one rep, so heavy sets of 3 or 5 count fairly' },
  { key: 'MOST_REPS', title: 'Most reps in one set', hint: 'Great for push-ups and pull-ups' },
];

export const MUSCLES = [
  'chest', 'shoulders', 'triceps', 'biceps', 'forearms', 'lats', 'middle back', 'lower back', 'traps',
  'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'abductors', 'adductors', 'neck',
];

export const RANK_COLORS = ['#E6C65C', '#C0C8D4', '#C98A5C'];

// "3d 4h left", "5h 10m left", "12m left" or "Finished"
export function timeLeft(endAt: string, now = Date.now()): string {
  const ms = new Date(endAt).getTime() - now;
  if (ms <= 0) return 'Finished';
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

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const BADGE_STYLE: Record<string, { text: string; fg: string; bg: string }> = {
  WINNER: { text: 'WINNER', fg: '#0B1422', bg: '#E6C65C' },
  MVP: { text: 'MVP', fg: '#0B1422', bg: '#C29BFF' },
  OUT: { text: 'OUT', fg: '#F2A0A0', bg: '#3A1F27' },
  SAFE: { text: 'SAFE', fg: '#5BD6A0', bg: '#12372D' },
  ON_TRACK: { text: 'ON TRACK', fg: '#8CB5EC', bg: '#1A2E4B' },
  AT_RISK: { text: 'AT RISK', fg: '#FFB066', bg: '#3A2A14' },
  REACHED: { text: 'REACHED', fg: '#5BD6A0', bg: '#12372D' },
  CONFIRMED: { text: 'CONFIRMED', fg: '#5BD6A0', bg: '#12372D' },
};