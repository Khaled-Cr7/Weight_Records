import React, { useState } from 'react';
import { ActivityIndicator, Alert, TouchableOpacity } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '@/lib/api';
import { AuthService } from '@/services/authService';
import type { AuthResponse } from '@/services/types/auth';
import { useAuth } from '@/store/auth';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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
      const back = Linking.createURL('google-auth');
      const { url, poll } = await AuthService.googleBegin(back);

      // Ask the server about once a second until Google is done (or 10 minutes pass)
      const watch = (async () => {
        const until = Date.now() + 10 * 60 * 1000;
        let afterClose = 0;
        while (!session && !problem && Date.now() < until) {
          await sleep(1000);
          if (!browserOpen && ++afterClose > 4) return; // closed and nothing came: give up
          try {
            session = (await AuthService.googlePoll(poll)) ?? session;
          } catch (err) {
            problem = err instanceof Error ? err.message : 'Google sign-in failed.';
          }
          if (session || problem) WebBrowser.dismissBrowser().catch(() => {});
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
        Alert.alert('Google sign-in', problem);
      }
    } catch (err) {
      browserOpen = false;
      const message =
        err instanceof ApiError && err.status === 503
          ? 'Google sign-in is not set up on the server yet. For now, please use your email and password.'
          : err instanceof Error
            ? err.message
            : 'Something went wrong. Please try again.';
      Alert.alert('Google sign-in', message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <TouchableOpacity
      onPress={start}
      disabled={busy}
      activeOpacity={0.8}
      className="h-14 rounded-2xl border border-[#344C66] bg-[#142238] flex-row items-center justify-center gap-3"
    >
      {busy ? <ActivityIndicator color="#F1F5FB" /> : <Ionicons name="logo-google" size={20} color="#F1F5FB" />}
      <Text className="text-[#F1F5FB] font-semibold text-base">{label}</Text>
    </TouchableOpacity>
  );
}
