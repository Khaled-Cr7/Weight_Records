import { apiDelete, apiGet, apiPost } from '@/lib/api';
import type { ChallengeDetail, ChallengeList, NewChallenge } from './types/challenge';

const enc = encodeURIComponent;

export const ChallengeService = {
  list: (): Promise<ChallengeList> => apiGet<ChallengeList>('/api/challenges'),
  get: (id: string): Promise<ChallengeDetail> => apiGet<ChallengeDetail>(`/api/challenges/${enc(id)}`),
  create: (body: NewChallenge) => apiPost<{ id: string }>('/api/challenges', body),
  join: (id: string) => apiPost<{ ok: boolean }>(`/api/challenges/${enc(id)}/join`, {}),
  decline: (id: string) => apiPost<{ ok: boolean }>(`/api/challenges/${enc(id)}/decline`, {}),
  leave: (id: string) => apiPost<{ ok: boolean }>(`/api/challenges/${enc(id)}/leave`, {}),
  remove: (id: string) => apiDelete<{ ok: boolean }>(`/api/challenges/${enc(id)}`),
};