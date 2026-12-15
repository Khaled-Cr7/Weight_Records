import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from "expo-router";
import "./globals.css";
import { useEffect, useMemo, useState }  from "react";
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Font from 'expo-font';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import LoadingScreen from "./loading"
import React from "react";
import { LoadingProvider } from '@/context/LoadingContext';
import { useAuth } from '@/store/auth';
import { DialogHost } from '@/components/ui/Dialog';

import { C, themeVars, useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

// After signing out (from any screen, or when the server rejects the token), close every open
// screen and go to Sign In. Without this a screen stacked over the tabs (Settings, Profile...)
// stays on top with no user and shows a blank page.
function SignedOutGuard() {
  const status = useAuth((state) => state.status);
  const segments = useSegments();
  const router = useRouter();
  const inAuth = segments[0] === '(auth)';

  useEffect(() => {
    if (status !== 'signedOut' || inAuth) return;
    if (router.canDismiss()) router.dismissAll();
    router.replace('/(auth)/Sign_In');
  }, [status, inAuth, router]);

  return null;
}

export default function RootLayout() {

  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    async function prepare() {
      try {
        await SplashScreen.hideAsync();
        // Check for a saved login and load the app's font while the loading screen is visible (at least 1 second)
        await Promise.all([
          useAuth.getState().restore(),
          Font.loadAsync({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold }).catch((e) =>
            console.warn('Font failed to load', e)
          ),
          new Promise((resolve) => setTimeout(resolve, 1000)),
        ]);
      } catch (error) {
        console.warn(error);
      } finally {
        setIsReady(true);
      }
    }

    prepare();
  }, []);



  const mode = useTheme((state) => state.mode);
  const background = useTheme((state) => state.background);
  const colourVars = useMemo(() => themeVars(mode, background), [mode, background]);
  // The colour behind every screen. Without it a white page shows for a moment while going back.
  const navTheme = useMemo(() => {
    const base = mode === 'dark' ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: C.bg, card: C.bg } };
  }, [mode, background]);

  // Show the loader while the app is doing its initial setup
  if (!isReady) return <LoadingScreen />;

  return (
    // key: a new theme draws every screen again, so colours set in code (C.<name>) change too
    <View key={`${mode}-${background}`} style={[{ flex: 1, backgroundColor: C.bg }, colourVars]}>
    <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
    <ThemeProvider value={navTheme}>
    <LoadingProvider>
    <SignedOutGuard />
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: C.bg } }}>
      {/* Note the parentheses here to match your folder name (tabs) */}
    <Stack.Screen name="(tabs)" />
    <Stack.Screen name="(auth)" />

      {/* <Stack.Screen
        name="schedule/[route]" // Matches the filename
        options={{
          headerShown: true,
          headerStyle: { backgroundColor: C.line2 },
          headerTintColor: '#dfe7ea',
          title: "Workout Details",
        }}
      /> */}
    </Stack>
    <DialogHost />
    </LoadingProvider>
    </ThemeProvider>
    </View>
  );
}
