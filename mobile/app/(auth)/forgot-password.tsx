import React, { useEffect, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { router } from 'expo-router';
import CustomButton from '@/components/CustomButton';
import CustomInput from '@/components/CustomInput';
import { CodeInput } from '@/components/CodeInput';
import { AuthService } from '@/services/authService';

import { showToast } from '@/components/ui/Dialog';
// Three steps: 1. your email  2. the code we email you  3. your new password
export default function ForgotPassword() {
  const [step, setStep] = useState<'email' | 'code' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
      setCode('');
      setStep('code');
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

  const checkCode = async (value: string) => {
    if (isLoading) return;
    setError('');
    setIsLoading(true);
    try {
      const { resetToken: token } = await AuthService.verifyResetCode(email.trim(), value);
      setResetToken(token);
      setStep('password');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setCode('');
    } finally {
      setIsLoading(false);
    }
  };

  const onCodeChange = (next: string) => {
    setCode(next);
    if (next.length === 6) checkCode(next);
  };

  const changePassword = async () => {
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords don't match");
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      await AuthService.resetPassword(resetToken, password);
      showToast('Password changed. You can now sign in with your new password.');
      router.replace('/Sign_In');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View className="flex-1 pb-10">
      {step === 'email' && (
        <>
          <CustomInput label="Email address" placeholder="Enter your email" value={email} onChangeText={setEmail} keyboardType="email-address" />
          {error !== '' && <Text className="text-[#F2A0A0] text-sm mt-4">{error}</Text>}
          <View className="mt-8">
            <CustomButton title="Send code" onPress={sendCode} isLoading={isLoading} />
          </View>
        </>
      )}

      {step === 'code' && (
        <>
          <Text className="text-[#91A5C0] text-sm leading-5 mb-6">
            {'If '}
            <Text className="text-[#DCE6F4] font-semibold">{email.trim()}</Text>
            {' has an account, we sent it a 6-digit code. Enter it below.'}
          </Text>

          <CodeInput value={code} onChange={onCodeChange} autoFocus />

          {error !== '' && <Text className="text-[#F2A0A0] text-sm mt-4">{error}</Text>}

          <View className="mt-8">
            <CustomButton title="Continue" onPress={() => checkCode(code)} isLoading={isLoading} />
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

      {step === 'password' && (
        <>
          <Text className="text-[#91A5C0] text-sm leading-5 mb-6">Code accepted. Choose your new password.</Text>

          <View className="gap-5">
            <CustomInput label="New password" placeholder="At least 8 characters" value={password} onChangeText={setPassword} secureTextEntery />
            <CustomInput label="Confirm new password" placeholder="Type it again" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntery />
          </View>

          {error !== '' && <Text className="text-[#F2A0A0] text-sm mt-4">{error}</Text>}

          <View className="mt-8">
            <CustomButton title="Change password" onPress={changePassword} isLoading={isLoading} />
          </View>
        </>
      )}

      <TouchableOpacity onPress={() => router.replace('/Sign_In')} className="items-center mt-8">
        <Text className="text-[#8CB5EC] text-sm font-bold">Back to sign in</Text>
      </TouchableOpacity>
    </View>
  );
}