import { prisma } from "./prisma.js";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// a1-a8: a colour with the user's initials; p1-p12: ready-made sport pictures.
// An uploaded photo is stored as "photo:<version>" and can only be set by POST /api/users/me/avatar.
export const AVATAR_KEYS = [
  ...["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"],
  ...Array.from({ length: 12 }, (_, i) => `p${i + 1}`),
];
// b1-b8: the colours of the profile banner (b1, the app's blue, when none is chosen)
export const BANNER_KEYS = ["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8"];

// What other people may see of a user
export const publicUserSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarKey: true,
} as const;

// A pair of users is stored once, with the smaller id first
export function sortedPair(x: string, y: string): { userAId: string; userBId: string } {
  return x < y ? { userAId: x, userBId: y } : { userAId: y, userBId: x };
}

export type Relation = "self" | "friend" | "outgoing" | "incoming" | "none";

// How `me` and `other` are connected (blocked users are handled separately with isBlockedEitherWay)
export async function relationBetween(me: string, other: string): Promise<Relation> {
  if (me === other) return "self";
  const row = await prisma.friendship.findUnique({
    where: { userAId_userBId: sortedPair(me, other) },
    select: { status: true, requestedById: true },
  });
  if (!row) return "none";
  if (row.status === "ACCEPTED") return "friend";
  return row.requestedById === me ? "outgoing" : "incoming";
}

export async function isBlockedEitherWay(me: string, other: string): Promise<boolean> {
  const count = await prisma.userBlock.count({
    where: { OR: [{ blockerId: me, blockedId: other }, { blockerId: other, blockedId: me }] },
  });
  return count > 0;
}

// Ids of everyone who is blocked by `me` or has blocked `me`
export async function blockedIdsFor(me: string): Promise<string[]> {
  const rows = await prisma.userBlock.findMany({
    where: { OR: [{ blockerId: me }, { blockedId: me }] },
    select: { blockerId: true, blockedId: true },
  });
  return rows.map((row) => (row.blockerId === me ? row.blockedId : row.blockerId));
}

const WEEK_MS = 7 * 24 * 3600 * 1000;
// A Monday at 00:00 UTC, used to count whole weeks
const MONDAY_EPOCH = Date.UTC(1970, 0, 5);

// Number of weeks in a row (counting back from this week, or last week if nothing yet this week) with at least one workout
export function weekStreak(dates: Date[], now = new Date()): number {
  const weeks = new Set(dates.map((date) => Math.floor((date.getTime() - MONDAY_EPOCH) / WEEK_MS)));
  let week = Math.floor((now.getTime() - MONDAY_EPOCH) / WEEK_MS);
  if (!weeks.has(week)) week -= 1;
  let streak = 0;
  while (weeks.has(week)) {
    streak++;
    week--;
  }
  return streak;
}