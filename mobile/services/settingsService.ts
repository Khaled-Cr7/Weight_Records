import { apiGet, apiPatch, apiPost } from '@/lib/api';
import type { AuthUser, UserSettings } from './types/auth';

export const SettingsService = {
  get: async (): Promise<UserSettings> => (await apiGet<{ settings: UserSettings }>('/api/settings')).settings,

  update: async (patch: Partial<UserSettings>): Promise<UserSettings> =>
    (await apiPatch<{ settings: UserSettings }>('/api/settings', patch)).settings,

  // Returns a new sign-in token (other devices are signed out)
  changePassword: (currentPassword: string, newPassword: string): Promise<{ token: string }> =>
    apiPost<{ token: string }>('/api/settings/password', { currentPassword, newPassword }),

  // Emails a code to the new address
  sendEmailCode: (newEmail: string, password: string): Promise<{ ok: true }> =>
    apiPost<{ ok: true }>('/api/settings/email/send', { newEmail, password }),

  changeEmail: (newEmail: string, code: string): Promise<{ user: AuthUser }> =>
    apiPost<{ user: AuthUser }>('/api/settings/email', { newEmail, code }),

  deleteAccount: (password: string): Promise<{ deleted: true }> =>
    apiPost<{ deleted: true }>('/api/settings/account/delete', { password }),
};
