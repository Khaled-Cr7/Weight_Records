// Shapes returned by /api/challenges (see server/src/routes/challenges.ts)
import type { PublicUser } from './social';

export type ChallengeKind = 'RACE' | 'STREAK' | 'FIRST_TO_LIFT' | 'BEST_LIFT' | 'TARGET_RACE' | 'TEAM_GOAL';
export type ChallengeMetric = 'WORKOUTS' | 'VOLUME' | 'SETS' | 'DURATION' | 'REPS';
export type LiftMeasure = 'HEAVIEST' | 'ONE_RM' | 'MOST_REPS';

export type Badge = 'WINNER' | 'OUT' | 'SAFE' | 'ON_TRACK' | 'AT_RISK' | 'REACHED' | 'CONFIRMED' | 'MVP';

export interface ExerciseRef {
  id: string;
  name: string;
}

export interface ChallengeListItem {
  id: string;
  name: string;
  kind: ChallengeKind;
  metric: ChallengeMetric | null;
  rule: string;
  exercise: ExerciseRef | null;
  startAt: string;
  endAt: string;
  ended: boolean;
  creator: PublicUser;
  memberCount: number;
  myRank: number | null; // null for invites
  myLabel: string | null;
  myBadge: Badge | null;
  myProgress: number | null;
}

export interface ChallengeList {
  invites: ChallengeListItem[];
  active: ChallengeListItem[];
  past: ChallengeListItem[];
}

export interface LeaderboardRow {
  user: PublicUser;
  value: number;
  rank: number;
  label: string;
  sub: string | null;
  at: string | null;
  badge: Badge | null;
  progress: number | null;
}

export interface StreakMember {
  userId: string;
  trained: number[]; // day numbers (0 = first day) the member trained
  weekResults: ('hit' | 'miss' | 'excused' | 'out' | 'pending')[];
  outWeek: number | null;
  misses: number;
}

export interface StreakInfo {
  perWeek: number;
  weeks: number;
  lives: number;
  todayIndex: number;
  currentWeek: number | null;
  totalDays: number;
  members: StreakMember[];
}

export interface TeamInfo {
  total: number;
  goal: number;
  progress: number;
  reached: boolean;
  label: string;
}

export interface LiftCandidate {
  setId: string;
  weightKg: number;
  reps: number;
  value: number;
  performedAt: string;
  workoutId: string;
  workoutName: string;
}

export interface PendingClaim {
  challengeId: string;
  challengeName: string;
  kind: ChallengeKind;
  rule: string;
  exercise: ExerciseRef | null;
  liftMeasure: LiftMeasure | null;
  set: LiftCandidate;
}

export interface ChallengeDetail {
  id: string;
  name: string;
  kind: ChallengeKind;
  metric: ChallengeMetric | null;
  rule: string;
  exercise: ExerciseRef | null;
  config: {
    muscle: string | null;
    targetValue: number | null;
    targetReps: number | null;
    liftMeasure: LiftMeasure | null;
    perWeek: number | null;
    weeks: number | null;
    lives: number | null;
  };
  startAt: string;
  endAt: string;
  ended: boolean;
  creator: PublicUser | null;
  isCreator: boolean;
  myStatus: 'INVITED' | 'JOINED';
  leaderboard: LeaderboardRow[];
  team: TeamInfo | null;
  streak: StreakInfo | null;
  pendingClaim: LiftCandidate | null;
  waiting: PublicUser[]; // invited, not answered yet (only the creator sees names)
  waitingCount: number;
}

// What the create screen sends (the server checks the fields that belong to each kind)
export interface NewChallenge {
  kind: ChallengeKind;
  name: string;
  friendIds: string[];
  tzOffsetMinutes: number;
  metric?: ChallengeMetric;
  exerciseId?: string;
  muscle?: string;
  days?: number;
  targetValue?: number;
  targetReps?: number;
  liftMeasure?: LiftMeasure;
  perWeek?: number;
  weeks?: number;
  lives?: number;
}