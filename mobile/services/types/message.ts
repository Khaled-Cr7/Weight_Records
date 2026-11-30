// Shapes returned by /api/messages (see server/src/routes/messages.ts)
import type { PublicUser } from './social';
import type { ShareKind } from './share';

export interface ChatShare {
  id: string | null; // null = the sender took it back
  kind: ShareKind | null;
  title: string | null;
  routineCount: number;
}

export interface ChatMessage {
  id: string;
  kind: 'TEXT' | 'SHARE';
  mine: boolean;
  createdAt: string;
  deleted: boolean;
  body: string | null;
  share: ChatShare | null;
}

export interface ChatPage {
  user: PublicUser;
  messages: ChatMessage[];
  hasMore: boolean;
  otherReadAt: string | null;
}

export interface ConversationItem {
  user: PublicUser;
  lastMessage: { preview: string; mine: boolean; createdAt: string } | null;
  unread: number;
}