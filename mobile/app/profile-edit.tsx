import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { AVATAR_KEYS, Avatar, avatarColor } from '@/components/Avatar';
import { useAuth } from '@/store/auth';
import { SocialService } from '@/services/socialService';
import { LeaderboardService } from '@/services/leaderboardService';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
export default function ProfileEdit() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const patchUser = useAuth((state) => state.patchUser);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatarKey, setAvatarKey] = useState(user?.avatarKey ?? 'a1');
  const [saving, setSaving] = useState(false);
  const [onBoards, setOnBoards] = useState(true);

  useEffect(() => {
    LeaderboardService.getPrivacy().then(setOnBoards).catch(() => {});
  }, []);

  if (!user) return null;

  const save = async () => {
    setSaving(true);
    try {
      const updated = await SocialService.updateMe({ displayName: displayName.trim(), bio: bio.trim(), avatarKey });
      await LeaderboardService.setPrivacy(onBoards);
      patchUser({ displayName: updated.displayName, bio: updated.bio, avatarKey: updated.avatarKey });
      router.back();
    } catch (e) {
      showAlert('Could not save', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'px-4 rounded-2xl bg-[#142238] border border-[#263B55] text-[#F1F5FB] text-base';

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Edit profile" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <View className="items-center">
            <Avatar user={{ ...user, displayName: displayName || null }} avatarKey={avatarKey} size={96} />
          </View>

          <View className="flex-row flex-wrap justify-center mt-5">
            {AVATAR_KEYS.map((key) => (
              <TouchableOpacity
                key={key}
                onPress={() => setAvatarKey(key)}
                activeOpacity={0.8}
                style={{ backgroundColor: avatarColor(key), borderWidth: avatarKey === key ? 3 : 0, borderColor: '#F1F5FB' }}
                className="w-12 h-12 rounded-full m-1.5"
              />
            ))}
          </View>

          <Text className="text-[#DCE6F4] text-sm font-semibold mt-8 mb-2">Display name</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={40}
            placeholder={user.username}
            placeholderTextColor="#7186A1"
            className={`h-14 ${inputClass}`}
          />

          <Text className="text-[#DCE6F4] text-sm font-semibold mt-5 mb-2">Bio</Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            maxLength={160}
            multiline
            placeholder="A line about your training"
            placeholderTextColor="#7186A1"
            textAlignVertical="top"
            className={`min-h-[96px] py-3 ${inputClass}`}
          />
          <Text className="text-[#7186A1] text-xs mt-1 text-right">{bio.length}/160</Text>

          <View className="flex-row items-center mt-6 p-4 rounded-2xl bg-[#142238] border border-[#263B55]">
            <View className="flex-1 pr-3">
              <Text className="text-[#F1F5FB] font-semibold">Show me on friends leaderboards</Text>
              <Text className="text-[#91A5C0] text-xs mt-1">When off, your friends will not see your numbers in the rankings.</Text>
            </View>
            <Switch value={onBoards} onValueChange={setOnBoards} trackColor={{ true: '#719AD1', false: '#263B55' }} thumbColor="#F1F5FB" />
          </View>

          <TouchableOpacity
            onPress={save}
            disabled={saving}
            activeOpacity={0.8}
            className={`h-14 rounded-2xl bg-[#719AD1] items-center justify-center mt-6 ${saving ? 'opacity-50' : ''}`}
          >
            <Text className="text-[#0B1422] font-bold text-base">{saving ? 'Saving...' : 'Save'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}