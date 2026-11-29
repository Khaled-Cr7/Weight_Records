import React, { useEffect, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import CustomButton from '@/components/CustomButton';
import CustomInput from '@/components/CustomInput';
import { CodeInput } from '@/components/CodeInput';
import { AuthService } from '@/services/authService';

export default function ForgotPassword() {
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  const sendCode = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Enter a valid email address');
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      await AuthService.forgotPassword(email.trim());
      setStep('reset');
      setWaitSeconds(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  const resend = async () => {
    setError('');
    try {
      await AuthService.forgotPassword(email.trim());
      setWaitSeconds(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    }
  };

  const reset = async () => {
    if (code.length !== 6) {
      setError('Enter the 6-digit code from your email');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      await AuthService.resetPassword(email.trim(), code, password);
      Alert.alert('Password changed', 'You can now sign in with your new password.');
      router.replace('/Sign_In');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View className="flex-1 pb-10">
      {step === 'email' ? (
        <>
          <CustomInput label="Email address" placeholder="Enter your email" value={email} onChangeText={setEmail} keyboardType="email-address" />
          {error !== '' && <Text className="text-[#F2A0A0] text-sm mt-4">{error}</Text>}
          <View className="mt-8">
            <CustomButton title="Send code" onPress={sendCode} isLoading={isLoading} />
          </View>
        </>
      ) : (
        <>
          <Text className="text-[#91A5C0] text-sm leading-5 mb-6">
            {'If '}
            <Text className="text-[#DCE6F4] font-semibold">{email.trim()}</Text>
            {' has an account, we sent it a 6-digit code. Enter the code and choose a new password.'}
          </Text>

          <CodeInput value={code} onChange={setCode} autoFocus />

          <View className="mt-6">
            <CustomInput label="New password" placeholder="At least 8 characters" value={password} onChangeText={setPassword} secureTextEntery />
          </View>

          {error !== '' && <Text className="text-[#F2A0A0] text-sm mt-4">{error}</Text>}

          <View className="mt-8">
            <CustomButton title="Change password" onPress={reset} isLoading={isLoading} />
          </View>

          <View className="flex-row items-center justify-center mt-8 gap-1">
            <Text className="text-[#91A5C0] text-sm">Didn't get it?</Text>
            {waitSeconds > 0 ? (
              <Text className="text-[#7186A1] text-sm font-semibold">{`Resend in ${waitSeconds}s`}</Text>
            ) : (
              <TouchableOpacity onPress={resend}>
                <Text className="text-[#8CB5EC] text-sm font-bold">Send a new code</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}

      <TouchableOpacity onPress={() => router.replace('/Sign_In')} className="items-center mt-8">
        <Text className="text-[#8CB5EC] text-sm font-bold">Back to sign in</Text>
      </TouchableOpacity>
    </View>
  );
}