import React, { useState } from 'react';
import { KeyboardAvoidingView, ScrollView } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomInput from '@/components/CustomInput';
import CustomButton from '@/components/CustomButton';
import { ApiError } from '@/lib/api';
import { SettingsService } from '@/services/settingsService';
import { useAuth } from '@/store/auth';

import { showToast } from '@/components/ui/Dialog';
export default function ChangePasswordScreen() {
  const router = useRouter();
  const replaceToken = useAuth((state) => state.replaceToken);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError('');
    if (!current) return setError('Enter your current password');
    if (next.length < 8) return setError('The new password must be at least 8 characters');
    if (next !== repeat) return setError("The new passwords don't match");
    setSaving(true);
    try {
      const { token } = await SettingsService.changePassword(current, next);
      await replaceToken(token);
      showToast('Password changed. Other devices have been signed out.');
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScreenHeader title="Change password" />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
          <CustomInput label="Current password" placeholder="Your current password" value={current} onChangeText={setCurrent} secureTextEntery />
          <CustomInput label="New password" placeholder="At least 8 characters" value={next} onChangeText={setNext} secureTextEntery />
          <CustomInput label="Repeat new password" placeholder="Type it again" value={repeat} onChangeText={setRepeat} secureTextEntery />
          {error ? <Text className="text-[#F2A0A0]">{error}</Text> : null}
          <CustomButton title="Change password" onPress={submit} isLoading={saving} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
