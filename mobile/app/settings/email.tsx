import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, TouchableOpacity } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomInput from '@/components/CustomInput';
import CustomButton from '@/components/CustomButton';
import { CodeInput } from '@/components/CodeInput';
import { ApiError } from '@/lib/api';
import { SettingsService } from '@/services/settingsService';
import { useAuth } from '@/store/auth';

import { showToast } from '@/components/ui/Dialog';
// Two steps: the new address and your password, then the code sent to the new address
export default function ChangeEmailScreen() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const patchUser = useAuth((state) => state.patchUser);

  const [step, setStep] = useState<'form' | 'code'>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = async () => {
    setError('');
    const address = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError('Enter a valid email address');
    if (!password) return setError('Enter your password');
    setBusy(true);
    try {
      await SettingsService.sendEmailCode(address, password);
      setStep('code');
      setCode('');
      setWait(60);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (value: string) => {
    if (busy || value.length !== 6) return;
    setError('');
    setBusy(true);
    try {
      const { user: updated } = await SettingsService.changeEmail(email.trim().toLowerCase(), value);
      patchUser({ email: updated.email, emailVerified: true });
      showToast(`Email changed. Your account now uses ${updated.email}.`);
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Check your connection and try again.');
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScreenHeader title="Change email" onBack={step === 'code' ? () => setStep('form') : undefined} />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
          {step === 'form' ? (
            <>
              <Text className="text-[#91A5C0]">
                Your email now: <Text className="text-[#F1F5FB] font-semibold">{user?.email}</Text>
                {'\n'}We will send a code to the new address to check it is yours.
              </Text>
              <CustomInput label="New email" placeholder="you@example.com" value={email} onChangeText={setEmail} keyboardType="email-address" />
              <CustomInput label="Password" placeholder="Your password" value={password} onChangeText={setPassword} secureTextEntery />
              {error ? <Text className="text-[#F2A0A0]">{error}</Text> : null}
              <CustomButton title="Send code" onPress={send} isLoading={busy} />
            </>
          ) : (
            <>
              <Text className="text-[#91A5C0]">
                Enter the 6-digit code we sent to <Text className="text-[#F1F5FB] font-semibold">{email.trim().toLowerCase()}</Text>.
              </Text>
              <CodeInput
                value={code}
                autoFocus
                onChange={(value) => {
                  setCode(value);
                  if (value.length === 6) void confirm(value);
                }}
              />
              {error ? <Text className="text-[#F2A0A0]">{error}</Text> : null}
              <CustomButton title="Confirm" onPress={() => confirm(code)} isLoading={busy} />
              <TouchableOpacity onPress={send} disabled={wait > 0 || busy} className="items-center py-2">
                <Text className={wait > 0 ? 'text-[#7186A1]' : 'text-[#8CB5EC] font-semibold'}>
                  {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
