import type { Ionicons } from '@expo/vector-icons';
import type { BoardMetric, BoardPeriod } from '@/services/types/leaderboard';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export interface Category {
  key: string;
  title: string;
  hint: string;
  icon: IconName;
  accent: string;
  colors: [string, string];
  metric: BoardMetric | null; // null = the Lifts category (has its own sub-choice)
  focus: boolean; // can be limited to an exercise or muscle
  period: boolean; // period filter applies
}

export const CATEGORIES: Category[] = [
  { key: 'volume', title: 'Volume', hint: 'Total weight lifted', icon: 'barbell', accent: '#8CB5EC', colors: ['#2B4C9B', '#4A7BD0'], metric: 'VOLUME', focus: true, period: true },
  { key: 'workouts', title: 'Workouts', hint: 'Sessions finished', icon: 'checkmark-done', accent: '#5BD6A0', colors: ['#14705A', '#2BA77F'], metric: 'WORKOUTS', focus: true, period: true },
  { key: 'days', title: 'Days trained', hint: 'Different days you trained', icon: 'calendar', accent: '#F2C46B', colors: ['#9A5B14', '#D08A22'], metric: 'DAYS', focus: false, period: true },
  { key: 'streak', title: 'Streak', hint: 'Weeks in a row you trained', icon: 'flame', accent: '#FF8A5B', colors: ['#A8381C', '#E8653A'], metric: 'WEEK_STREAK', focus: false, period: false },
  { key: 'sets', title: 'Sets', hint: 'Working sets done', icon: 'layers', accent: '#C79BF2', colors: ['#5B2E96', '#8B54D0'], metric: 'SETS', focus: true, period: true },
  { key: 'reps', title: 'Reps', hint: 'Total repetitions', icon: 'repeat', accent: '#7FD6E8', colors: ['#17697F', '#2BA0BC'], metric: 'REPS', focus: true, period: true },
  { key: 'time', title: 'Time', hint: 'Time spent training', icon: 'time', accent: '#F2A0C0', colors: ['#9B2B5B', '#D0507F'], metric: 'DURATION', focus: false, period: true },
  { key: 'lifts', title: 'Lifts', hint: 'Best set on one exercise', icon: 'trophy', accent: '#E6C65C', colors: ['#8A6A10', '#C99A1E'], metric: null, focus: false, period: true },
];

export const LIFT_METRICS: { key: BoardMetric; label: string }[] = [
  { key: 'HEAVIEST', label: 'Heaviest' },
  { key: 'ONE_RM', label: 'Est. 1RM' },
  { key: 'MAX_REPS', label: 'Most reps' },
];

export const PERIODS: { key: BoardPeriod; label: string; text: string }[] = [
  { key: 'WEEK', label: 'Week', text: 'this week' },
  { key: 'MONTH', label: 'Month', text: 'this month' },
  { key: 'D30', label: '30 days', text: 'the last 30 days' },
  { key: 'ALL', label: 'All time', text: 'all time' },
];