import React, { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import CustomButton from '@/components/CustomButton';
import { CodeInput } from '@/components/CodeInput';
import { ApiError } from '@/lib/api';
import { AuthService } from '@/services/authService';
import { useAuth } from '@/store/auth';

import { C } from '@/lib/theme';
export default function VerifyEmailScreen() {
  const status = useAuth((state) => state.status);
  const user = useAuth((state) => state.user);
  const verifyEmail = useAuth((state) => state.verifyEmail);
  const signOut = useAuth((state) => state.signOut);

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(30); // a code was just sent when we got here

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  if (status === 'loading') return null;
  if (status !== 'signedIn') return <Redirect href="/(auth)/Sign_In" />;
  if (user?.emailVerified) return <Redirect href="/" />;

  const submit = async (value: string) => {
    if (isLoading) return;
    setError('');
    setInfo('');
    setIsLoading(true);
    try {
      await verifyEmail(value);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setCode('');
    } finally {
      setIsLoading(false);
    }
  };

  const onChange = (next: string) => {
    setCode(next);
    if (next.length === 6) submit(next);
  };

  const resend = async () => {
    setError('');
    setInfo('');
    try {
      await AuthService.sendVerification();
      setInfo('A new code is on its way.');
      setWaitSeconds(60);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const match = /(\d+) seconds/.exec(err.message);
        setWaitSeconds(match ? Number(match[1]) : 30);
      }
      setError(err instanceof Error ? err.message : 'Something went wrong');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <KeyboardAvoidingView className="flex-1" behavior="padding">
        <ScrollView className="flex-1" contentContainerClassName="flex-grow px-7" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View className="items-center pt-12 pb-8">
            <Image source={require('../assets/images/repsy-symbol-transparent.png')} className="w-20 h-20" resizeMode="contain" />
          </View>

          <View className="w-14 h-14 rounded-2xl bg-th-sel border border-th-selline items-center justify-center">
            <Ionicons name="mail-outline" size={28} color={C.accent} />
          </View>

          <Text className="text-th-text text-[28px] font-bold mt-5">Verify your email</Text>
          <Text className="text-th-muted text-sm mt-2 leading-5">
            {'We sent a 6-digit code to '}
            <Text className="text-th-text2 font-semibold">{user?.email}</Text>
            {'. Enter it below to continue.'}
          </Text>

          <View className="mt-8">
            <CodeInput value={code} onChange={onChange} autoFocus />
          </View>

          {error !== '' && <Text className="text-th-red text-sm mt-4">{error}</Text>}
          {info !== '' && <Text className="text-th-accent text-sm mt-4">{info}</Text>}

          <View className="mt-8">
            <CustomButton title="Verify" onPress={() => submit(code)} isLoading={isLoading} />
          </View>

          <View className="flex-row items-center justify-center mt-8 gap-1">
            <Text className="text-th-muted text-sm">Didn't get it?</Text>
            {waitSeconds > 0 ? (
              <Text className="text-th-dim text-sm font-semibold">{`Resend in ${waitSeconds}s`}</Text>
            ) : (
              <TouchableOpacity onPress={resend}>
                <Text className="text-th-accent text-sm font-bold">Send a new code</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text className="text-th-dim text-xs text-center mt-2">Check your spam folder too.</Text>

          <TouchableOpacity onPress={() => signOut()} className="items-center mt-10 pb-10">
            <Text className="text-th-muted text-sm">Wrong email? <Text className="text-th-accent font-bold">Sign out</Text></Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}