// services/types/auth.ts
// Shapes returned by the Repsy API (see server/src/routes/auth.ts)

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  displayName: string | null;
  avatarKey: string | null;
  bannerKey?: string | null; // colour of the profile banner (b1..b8)
  bio: string | null;
  emailVerified: boolean;
  createdAt: string;
  settings: UserSettings | null;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}
export interface UserSettings {
  weightUnit: 'KG' | 'LB';
  defaultRestSeconds: number;
  weeklyWorkoutGoal: number;
}
