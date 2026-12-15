import React, { useState } from 'react';
import { ActivityIndicator, TouchableOpacity } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import { router } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '@/lib/api';
import { AuthService } from '@/services/authService';
import type { AuthResponse } from '@/services/types/auth';
import { useAuth } from '@/store/auth';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The link that opens this app again. Inside Expo Go it must be Expo Go's own exp:// address
// (Expo Go does not answer to the app's "repsy://" scheme); a real build uses repsy://.
function returnLink(): string {
  const host = Constants.expoConfig?.hostUri;
  if (isRunningInExpoGo() && host) return `exp://${host}/--/google-auth`;
  return Linking.createURL('google-auth');
}

// Closes the browser where the platform allows it (iOS; Android has no way to do this)
function closeBrowser() {
  try {
    void Promise.resolve(WebBrowser.dismissBrowser()).catch(() => {});
  } catch {
    // not available
  }
}

// "Continue with Google": the server gives us Google's sign-in address and a private key. We open
// Google in the browser and, while it is open, ask the server (with the key) whether the sign-in is done.
// The page Google ends on also tries to jump back into the app with a one-time code; whichever
// arrives first signs the user in. (Chrome does not always allow that jump inside Expo Go.)
export function GoogleButton({ label = 'Continue with Google' }: { label?: string }) {
  const startGoogleSession = useAuth((state) => state.startGoogleSession);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    let browserOpen = true;
    let session: AuthResponse | null = null;
    let problem = '';

    try {
      const back = returnLink();
      const { url, poll } = await AuthService.googleBegin(back);

      // Keep one request open on the server until Google is done. (Android pauses timers while the
      // browser is in front, so this loop must not depend on them; the server does the waiting.)
      const ask = async (wait: boolean) => {
        try {
          session = (await AuthService.googlePoll(poll, wait)) ?? session;
        } catch (err) {
          problem = err instanceof Error ? err.message : 'Google sign-in failed.';
        }
      };
      const watch = (async () => {
        const until = Date.now() + 10 * 60 * 1000;
        while (browserOpen && !session && !problem && Date.now() < until) await ask(true);
        if (session || problem) {
          closeBrowser();
          return;
        }
        // The browser was closed: Google may have just finished, so check a few more times
        for (let i = 0; i < 3 && !session && !problem; i++) {
          await ask(false);
          if (!session && !problem) await sleep(700);
        }
      })();

      const result = await WebBrowser.openAuthSessionAsync(url, back);
      browserOpen = false;

      // The page managed to jump back with a code
      if (result.type === 'success' && !session) {
        const { queryParams } = Linking.parse(result.url);
        const code = typeof queryParams?.code === 'string' ? queryParams.code : '';
        const error = typeof queryParams?.error === 'string' ? queryParams.error : '';
        if (code) {
          try {
            session = await AuthService.googleExchange(code);
          } catch {
            // the poll may have used the sign-in already; it is checked below
          }
        } else if (error) problem = error;
      }

      await watch;
      if (session) {
        await startGoogleSession(session);
        router.replace('/');
      } else if (problem && problem !== 'cancelled') {
        showAlert('Google sign-in', problem);
      }
    } catch (err) {
      browserOpen = false;
      const message =
        err instanceof ApiError && err.status === 503
          ? 'Google sign-in is not set up on the server yet. For now, please use your email and password.'
          : err instanceof Error
            ? err.message
            : 'Something went wrong. Please try again.';
      showAlert('Google sign-in', message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <TouchableOpacity
      onPress={start}
      disabled={busy}
      activeOpacity={0.8}
      className="h-14 rounded-2xl border border-th-line2 bg-th-card flex-row items-center justify-center gap-3"
    >
      {busy ? <ActivityIndicator color={C.text} /> : <Ionicons name="logo-google" size={20} color={C.text} />}
      <Text className="text-th-text font-semibold text-base">{label}</Text>
    </TouchableOpacity>
  );
}
