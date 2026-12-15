import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '@/components/ui/Text';
import CustomInput from '@/components/CustomInput';
import CustomButton from '@/components/CustomButton';
import { Link, router } from 'expo-router';
import { GoogleButton } from '@/components/GoogleButton';
import { useAuth } from '@/store/auth';

import { C } from '@/lib/theme';
const Sign_IN = () => {
  const signIn = useAuth((state) => state.signIn);

  const [form, setForm] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (email: string, password: string) => {
    setError('');
    setIsLoading(true);

    try {
      await signIn(email.trim(), password);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignIn = () => {
    if (!form.email.trim() || !form.password) {
      setError('Enter your email and password');
      return;
    }
    submit(form.email, form.password);
  };

  return (
    <View className="flex-1 pb-10">
      <View className="gap-5">
        <CustomInput
          label="Email address"
          placeholder="Enter your email"
          value={form.email}
          onChangeText={(text) =>
            setForm((prev) => ({ ...prev, email: text }))
          }
          keyboardType="email-address"
        />

        <CustomInput
          label="Password"
          placeholder="Enter your password"
          value={form.password}
          onChangeText={(text) =>
            setForm((prev) => ({ ...prev, password: text }))
          }
          secureTextEntery={true}
        />

        <Link href={'/forgot-password' as any} asChild>
          <TouchableOpacity className="self-end -mt-2">
            <Text className="text-sm font-semibold" style={{ color: C.accent }}>
              Forgot password?
            </Text>
          </TouchableOpacity>
        </Link>
      </View>

      {error !== '' && (
        <Text className="text-th-red text-sm mt-4">{error}</Text>
      )}

      <View className="mt-8">
        <CustomButton
          title="Sign In"
          onPress={handleSignIn}
          isLoading={isLoading}
        />
      </View>

      <View className="flex-row items-center gap-4 my-8">
        <View className="flex-1 h-px bg-th-line" />
        <Text className="text-th-dim text-sm">
          or
        </Text>
        <View className="flex-1 h-px bg-th-line" />
      </View>

      <GoogleButton />

      <View className="flex-row items-center justify-center mt-10 gap-1">
        <Text className="text-th-muted text-sm">
          Don't have an account?
        </Text>

        <Link href="/Sign_Up" asChild>
          <TouchableOpacity>
            <Text
              className="font-bold text-sm"
              style={{ color: C.accent }}
            >
              Sign Up
            </Text>
          </TouchableOpacity>
        </Link>
      </View>
    </View>
  );
};

export default Sign_IN;