import React from 'react';
import { View, Image, KeyboardAvoidingView, ScrollView } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, Slot, usePathname } from 'expo-router';
import { useAuth } from '@/store/auth';

export default function AuthLayout() {
  const pathname = usePathname();
  const status = useAuth((state) => state.status);
  const user = useAuth((state) => state.user);

  const heading = pathname.includes('Sign_In')
    ? { title: 'Welcome back', text: 'Sign in to continue your fitness journey.' }
    : pathname.includes('forgot-password')
      ? { title: 'Reset your password', text: "We'll email you a code to choose a new one." }
      : { title: 'Create your account', text: 'Start tracking your progress with Repsy.' };

  // Already signed in: skip the sign-in screens (an unverified email goes to the verification screen first)
  if (status === 'signedIn') {
    return <Redirect href={user && !user.emailVerified ? ('/verify-email' as any) : '/'} />;
  }

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <KeyboardAvoidingView
        className="flex-1"
        behavior="padding"
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="flex-grow px-7"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Branding */}
          <View className="items-center pt-12 pb-10">
            <Image
              source={require('../../assets/images/repsy-symbol-transparent.png')}
              className="w-24 h-24"
              resizeMode="contain"
            />

            <Text className="text-[#F1F5FB] text-3xl font-bold tracking-wider mt-3">
              Repsy
            </Text>

            <Text className="text-[#91A5C0] text-xs tracking-widest mt-2">
              Train. Track. Progress.
            </Text>
          </View>

          {/* Page heading */}
          <View className="mb-8">
            <Text className="text-[#F1F5FB] text-[30px] font-bold">
              {heading.title}
            </Text>

            <Text className="text-[#91A5C0] text-sm mt-2">
              {heading.text}
            </Text>
          </View>

          {/* Sign In or Sign Up content */}
          <Slot />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}