import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api';
import type {
  BlockedRow,
  FriendsOverview,
  ProfileEdit,
  PublicUser,
  Relation,
  SearchResult,
  UserProfile,
} from './types/social';

const enc = encodeURIComponent;

export const SocialService = {
  overview: (): Promise<FriendsOverview> => apiGet<FriendsOverview>('/api/friends'),

  search: async (q: string): Promise<SearchResult[]> => {
    const { users } = await apiGet<{ users: SearchResult[] }>('/api/users/search', { q });
    return users;
  },

  profile: (id: string): Promise<UserProfile> => apiGet<UserProfile>(`/api/users/${enc(id)}`),

  // Sets a picture from the phone's gallery as the avatar
  uploadAvatar: async (image: string, mime: 'image/jpeg' | 'image/png'): Promise<PublicUser & { bio: string | null }> => {
    const { user } = await apiPost<{ user: PublicUser & { bio: string | null } }>('/api/users/me/avatar', { image, mime });
    return user;
  },

  updateMe: async (body: ProfileEdit): Promise<PublicUser & { bio: string | null; bannerKey?: string | null }> => {
    const { user } = await apiPatch<{ user: PublicUser & { bio: string | null; bannerKey?: string | null } }>('/api/users/me', body);
    return user;
  },

  // Returns the new relation ("outgoing", or "friend" if they had already asked you)
  sendRequest: async (userId: string): Promise<Relation> => {
    const { relation } = await apiPost<{ relation: Relation }>('/api/friends/requests', { userId });
    return relation;
  },

  accept: (userId: string) => apiPost<{ relation: Relation }>(`/api/friends/requests/${enc(userId)}/accept`, {}),

  // Decline an incoming request or cancel one you sent
  removeRequest: (userId: string) => apiDelete<{ relation: Relation }>(`/api/friends/requests/${enc(userId)}`),

  unfriend: (userId: string) => apiDelete<{ relation: Relation }>(`/api/friends/${enc(userId)}`),

  blocked: async (): Promise<BlockedRow[]> => {
    const { blocked } = await apiGet<{ blocked: BlockedRow[] }>('/api/friends/blocked');
    return blocked;
  },

  block: (userId: string) => apiPost<{ blocked: boolean }>(`/api/friends/blocked/${enc(userId)}`, {}),

  unblock: (userId: string) => apiDelete<{ blocked: boolean }>(`/api/friends/blocked/${enc(userId)}`),
};