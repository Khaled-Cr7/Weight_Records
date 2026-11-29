import { apiDelete, apiGet, apiPost } from '@/lib/api';
import type { Inbox, ShareKind, SharePreview } from './types/share';

const enc = encodeURIComponent;

export const ShareService = {
  // Sends a copy of one of your programs/routines to friends
  send: (kind: ShareKind, itemId: string, recipientIds: string[]) =>
    apiPost<{ sent: number }>('/api/shares', { kind, itemId, recipientIds }),

  inbox: (): Promise<Inbox> => apiGet<Inbox>('/api/shares/inbox'),

  get: (id: string): Promise<SharePreview> => apiGet<SharePreview>(`/api/shares/${enc(id)}`),

  // Adds a copy to your library; returns what was created
  save: (id: string) => apiPost<{ kind: ShareKind; id: string }>(`/api/shares/${enc(id)}/save`, {}),

  remove: (id: string) => apiDelete<{ ok: boolean }>(`/api/shares/${enc(id)}`),
};