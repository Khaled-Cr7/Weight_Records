import React, { useState } from 'react';
import { ActivityIndicator, Alert, TouchableOpacity } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { apiBaseUrl } from '@/lib/api';
import { AuthService } from '@/services/authService';
import { useAuth } from '@/store/auth';

// "Continue with Google": opens Google in the browser through our server, which sends the
// browser back to the app with a one-time code. The code is then swapped for a normal session.
export function GoogleButton({ label = 'Continue with Google' }: { label?: string }) {
  const signInWithGoogle = useAuth((state) => state.signInWithGoogle);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const { enabled } = await AuthService.googleStatus();
      if (!enabled) {
        Alert.alert('Not set up yet', 'Google sign-in is not set up on the server yet. For now, please use your email and password.');
        return;
      }

      const back = Linking.createURL('google-auth');
      const url = `${apiBaseUrl()}/api/auth/google/start?app=${encodeURIComponent(back)}`;
      const result = await WebBrowser.openAuthSessionAsync(url, back);
      if (result.type !== 'success') return; // closed the browser

      const { queryParams } = Linking.parse(result.url);
      const code = typeof queryParams?.code === 'string' ? queryParams.code : '';
      const error = typeof queryParams?.error === 'string' ? queryParams.error : '';
      if (!code) {
        if (error && error !== 'cancelled') Alert.alert('Google sign-in', error);
        return;
      }
      await signInWithGoogle(code);
      router.replace('/');
    } catch (err) {
      Alert.alert('Google sign-in', err instanceof Error ? err.message : 'Something went wrong. Please try again.');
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
