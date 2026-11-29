// Shapes returned by /api/shares (see server/src/routes/shares.ts)
import type { PublicUser } from './social';
import type { RepMode, SetType } from './program';

export type ShareKind = 'PROGRAM' | 'ROUTINE';

export interface InboxItem {
  id: string;
  kind: ShareKind;
  title: string;
  createdAt: string;
  routineCount: number;
  saved: boolean;
  sender: PublicUser;
}

export interface Inbox {
  items: InboxItem[];
  unsaved: number;
}

export interface SharedSet {
  setType: SetType;
  targetWeightKg: number | null;
  repMode: RepMode;
  targetReps: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
}

export interface SharedExercise {
  exerciseId: string;
  name: string;
  equipment: string | null;
  notes: string | null;
  restSeconds: number;
  sets: SharedSet[];
}

export interface SharedRoutine {
  name: string;
  description: string | null;
  exercises: SharedExercise[];
}

export interface SharePreview {
  id: string;
  kind: ShareKind;
  sender: PublicUser | null;
  isMine: boolean;
  createdAt: string;
  saved: boolean;
  content: {
    name: string;
    description: string | null;
    imageKey: string | null;
    routines: SharedRoutine[];
  };
}