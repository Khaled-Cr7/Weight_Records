// Shapes returned by /api/friends and /api/users (see server/src/routes)

export type Relation = 'self' | 'friend' | 'outgoing' | 'incoming' | 'none';

export interface PublicUser {
  id: string;
  username: string;
  displayName: string | null;
  avatarKey: string | null;
}

export interface FriendRow {
  user: PublicUser;
  since: string;
  requestedByMe?: boolean; // true when this user sent the request that was accepted
}

export interface RequestRow {
  user: PublicUser;
  requestedAt: string;
}

export interface FriendsOverview {
  friends: FriendRow[];
  incoming: RequestRow[];
  outgoing: RequestRow[];
}

export interface SearchResult extends PublicUser {
  relation: Relation;
}

export interface ProfileStats {
  workoutCount: number;
  last30Days: number;
  weekStreak: number;
  lastWorkoutAt: string | null;
}

export interface UserProfile {
  user: PublicUser & { bio: string | null; createdAt: string; bannerKey?: string | null };
  relation: Relation;
  stats: ProfileStats | null; // only for yourself and friends
  sharedChallenges?: SharedChallenge[]; // challenges you and this friend have both joined
}

export interface SharedChallenge {
  id: string;
  name: string;
  kind: import('./challenge').ChallengeKind;
  endAt: string;
  ended: boolean;
}

export interface BlockedRow {
  user: PublicUser;
  blockedAt: string;
}

export interface ProfileEdit {
  displayName?: string;
  bio?: string;
  avatarKey?: string;
  bannerKey?: string;
}