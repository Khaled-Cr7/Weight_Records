import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomInput from '@/components/CustomInput';
import { ApiError } from '@/lib/api';
import { SettingsService } from '@/services/settingsService';
import { useAuth } from '@/store/auth';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
const LOST = [
  'Your workouts, routines and programs',
  'Your food diary, goals and custom foods',
  'Your friends, chats, shares and challenges',
];

export default function DeleteAccountScreen() {
  const signOut = useAuth((state) => state.signOut);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    try {
      await SettingsService.deleteAccount(password);
      await signOut();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Check your connection and try again.');
      setBusy(false);
    }
  };

  const confirm = () => {
    setError('');
    if (!password) return setError('Enter your password');
    showAlert('Delete your account?', 'Everything is removed for good. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-th-bg" edges={['top']}>
      <ScreenHeader title="Delete account" />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
          <View className="bg-th-redbg2 border border-th-redline rounded-2xl p-4">
            <View className="flex-row items-center">
              <Ionicons name="warning-outline" size={20} color={C.red} />
              <Text className="text-th-red font-bold text-base ml-2">This deletes everything</Text>
            </View>
            {LOST.map((line) => (
              <Text key={line} className="text-th-text2 mt-2">• {line}</Text>
            ))}
            <Text className="text-th-muted text-xs mt-3">It cannot be undone.</Text>
          </View>
          <CustomInput label="Password" placeholder="Enter your password to confirm" value={password} onChangeText={setPassword} secureTextEntery />
          {error ? <Text className="text-th-red">{error}</Text> : null}
          <TouchableOpacity onPress={confirm} disabled={busy} activeOpacity={0.85} className={`h-14 bg-[#D9534F] rounded-2xl items-center justify-center ${busy ? 'opacity-60' : ''}`}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text className="text-white font-bold text-base">Delete my account</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
