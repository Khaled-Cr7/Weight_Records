// Shapes returned by /api/messages (see server/src/routes/messages.ts)
import type { PublicUser } from './social';
import type { ShareKind } from './share';

export interface ChatShare {
  id: string | null; // null = no longer available
  kind: ShareKind | null;
  title: string | null;
  routineCount: number;
}

export interface ChatExercise {
  id: string;
  name: string;
  equipment: string | null;
  muscle: string | null;
  image: string | null;
}

export interface ChatMessage {
  id: string;
  kind: 'TEXT' | 'SHARE' | 'EXERCISE';
  mine: boolean;
  createdAt: string;
  deleted: boolean;
  edited: boolean;
  body: string | null;
  share: ChatShare | null;
  exercise: ChatExercise | null;
}

// OK = you can write; the others make the chat read-only
export type ChatState = 'OK' | 'NOT_FRIENDS' | 'BLOCKED_BY_ME' | 'BLOCKED_BY_THEM';

export interface ChatPage {
  user: PublicUser;
  state: ChatState;
  messages: ChatMessage[];
  hasMore: boolean;
  otherReadAt: string | null;
}

export interface ConversationItem {
  user: PublicUser;
  state: ChatState;
  lastMessage: { preview: string; mine: boolean; createdAt: string } | null;
  unread: number;
}