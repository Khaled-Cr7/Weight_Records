import * as SecureStore from 'expo-secure-store';
import type { FriendRow, FriendsOverview } from '@/services/types/social';

// Remembers when the user last opened their friends list, so the app can point out
// friend requests they sent that have been accepted since then.
const keyFor = (userId: string) => `repsy_friends_seen_${userId}`;

export async function friendsSeenAt(userId: string): Promise<number> {
  try {
    const saved = await SecureStore.getItemAsync(keyFor(userId));
    if (saved) return Number(saved) || 0;
    // First time on this phone: start from now, so old friendships are not shown as new
    await markFriendsSeen(userId);
    return Date.now();
  } catch {
    return Date.now();
  }
}

export async function markFriendsSeen(userId: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(keyFor(userId), String(Date.now()));
  } catch {
    /* best effort */
  }
}

// Requests the user sent that were accepted after `seenAt`
export function newlyAccepted(data: FriendsOverview | null, seenAt: number): FriendRow[] {
  return (data?.friends ?? []).filter((f) => f.requestedByMe && new Date(f.since).getTime() > seenAt);
}
