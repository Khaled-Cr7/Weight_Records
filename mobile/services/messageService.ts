import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api';
import type { ChatMessage, ChatPage, ConversationItem } from './types/message';

const enc = encodeURIComponent;

export const MessageService = {
  conversations: (): Promise<{ items: ConversationItem[]; unread: number }> => apiGet('/api/messages/conversations'),
  unread: async (): Promise<number> => (await apiGet<{ unread: number }>('/api/messages/unread')).unread,

  // Latest page, or only what is newer than afterId (polling), or older than beforeId (scroll up)
  chat: (userId: string, cursor?: { afterId?: string; beforeId?: string }): Promise<ChatPage> => {
    const q = cursor?.afterId ? `?afterId=${enc(cursor.afterId)}` : cursor?.beforeId ? `?beforeId=${enc(cursor.beforeId)}` : '';
    return apiGet<ChatPage>(`/api/messages/with/${enc(userId)}${q}`);
  },
  send: (userId: string, body: string) => apiPost<ChatMessage>(`/api/messages/with/${enc(userId)}`, { body }),
  sendExercise: (userId: string, exerciseId: string) => apiPost<ChatMessage>(`/api/messages/with/${enc(userId)}`, { exerciseId }),
  edit: (messageId: string, body: string) => apiPatch<ChatMessage>(`/api/messages/${enc(messageId)}`, { body }),
  forward: (messageId: string, recipientIds: string[]) => apiPost<{ sent: number }>('/api/messages/forward', { messageId, recipientIds }),
  // Deletes the chat for you only
  deleteChat: (userId: string) => apiDelete<{ ok: boolean }>(`/api/messages/with/${enc(userId)}`),
  markRead: (userId: string) => apiPost<{ ok: boolean }>(`/api/messages/with/${enc(userId)}/read`, {}),
  remove: (messageId: string) => apiDelete<{ ok: boolean }>(`/api/messages/${enc(messageId)}`),
};