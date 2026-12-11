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

  // Checks the emailed code; the answer is needed to choose the new password
  verifyResetCode: (email: string, code: string): Promise<{ resetToken: string }> => {
    return apiPost<{ resetToken: string }>('/api/auth/verify-reset-code', { email, code });
  },

  resetPassword: (resetToken: string, password: string): Promise<{ ok: true }> => {
    return apiPost<{ ok: true }>('/api/auth/reset-password', { resetToken, password });
  },

  // Google sign-in: is it set up on the server, and swap the one-time code for a session
  googleStatus: (): Promise<{ enabled: boolean }> => {
    return apiGet<{ enabled: boolean }>('/api/auth/google/status');
  },

  googleBegin: (app: string): Promise<{ url: string; poll: string }> => {
    return apiPost<{ url: string; poll: string }>('/api/auth/google/begin', { app });
  },

  // null while the Google page is still open
  // wait: the server holds the request a few seconds until Google is done
  googlePoll: async (poll: string, wait = true): Promise<AuthResponse | null> => {
    const answer = await apiPost<AuthResponse | { waiting: true }>('/api/auth/google/poll', { poll, wait });
    return 'token' in answer ? answer : null;
  },

  googleExchange: (code: string): Promise<AuthResponse> => {
    return apiPost<AuthResponse>('/api/auth/google/exchange', { code });
  },

  // The signed-in user (needs the token, which lib/api.ts attaches)
  me: (): Promise<{ user: AuthUser }> => {
    return apiGet<{ user: AuthUser }>('/api/auth/me');
  },
};