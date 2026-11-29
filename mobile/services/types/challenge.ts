// Shapes returned by /api/challenges (see server/src/routes/challenges.ts)
import type { PublicUser } from './social';

export type ChallengeMetric = 'WORKOUTS' | 'VOLUME' | 'SETS' | 'DURATION';

export interface ChallengeListItem {
  id: string;
  name: string;
  metric: ChallengeMetric;
  startAt: string;
  endAt: string;
  creator: PublicUser;
  memberCount: number;
  myRank: number | null; // null for invites
  myValue: number | null;
  ended: boolean;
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
}

export interface ChallengeDetail {
  id: string;
  name: string;
  metric: ChallengeMetric;
  startAt: string;
  endAt: string;
  ended: boolean;
  creator: PublicUser | null;
  isCreator: boolean;
  myStatus: 'INVITED' | 'JOINED';
  leaderboard: LeaderboardRow[];
  waiting: PublicUser[]; // invited, not answered yet (only the creator sees names)
  waitingCount: number;
}

export interface NewChallenge {
  name: string;
  metric: ChallengeMetric;
  days: number;
  friendIds: string[];
}