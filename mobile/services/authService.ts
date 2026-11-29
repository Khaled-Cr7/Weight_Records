import { apiGet, apiPost } from '@/lib/api';
import type { AuthResponse, AuthUser } from './types/auth';

export const AuthService = {
  login: (email: string, password: string): Promise<AuthResponse> => {
    return apiPost<AuthResponse>('/api/auth/login', { email, password });
  },

  register: (email: string, username: string, password: string): Promise<AuthResponse> => {
    return apiPost<AuthResponse>('/api/auth/register', { email, username, password });
  },

  // Emails a new verification code to the signed-in user
  sendVerification: (): Promise<{ ok: true }> => {
    return apiPost<{ ok: true }>('/api/auth/verify-email/send', {});
  },

  verifyEmail: (code: string): Promise<{ user: AuthUser }> => {
    return apiPost<{ user: AuthUser }>('/api/auth/verify-email', { code });
  },

  // Emails a password reset code (the answer is the same whether or not the email has an account)
  forgotPassword: (email: string): Promise<{ ok: true }> => {
    return apiPost<{ ok: true }>('/api/auth/forgot-password', { email });
  },

  resetPassword: (email: string, code: string, password: string): Promise<{ ok: true }> => {
    return apiPost<{ ok: true }>('/api/auth/reset-password', { email, code, password });
  },

  // The signed-in user (needs the token, which lib/api.ts attaches)
  me: (): Promise<{ user: AuthUser }> => {
    return apiGet<{ user: AuthUser }>('/api/auth/me');
  },
};