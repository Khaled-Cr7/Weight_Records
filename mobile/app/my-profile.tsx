import React, { useCallback, useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/store/auth';
import { Avatar } from '@/components/Avatar';
import { ProfileStats } from '@/components/ProfileStats';
import { SocialService } from '@/services/socialService';
import type { ProfileStats as Stats } from '@/services/types/social';

function Row({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 py-4 mb-2"
    >
      <Ionicons name={icon} size={20} color="#8CB5EC" />
      <Text className="text-[#F1F5FB] font-semibold text-base ml-3 flex-1">{label}</Text>
      <Ionicons name="chevron-forward" size={18} color="#7186A1" />
    </TouchableOpacity>
  );
}

export default function MyProfile() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const signOut = useAuth((state) => state.signOut);
  const [stats, setStats] = useState<Stats | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      SocialService.profile(user.id)
        .then((p) => setStats(p.stats))
        .catch(() => {});
    }, [user?.id])
  );

  if (!user) return null;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }}>
        <TouchableOpacity
          onPress={() => router.back()}
          activeOpacity={0.8}
          className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center mb-4"
        >
          <Ionicons name="chevron-back" size={22} color="#F1F5FB" />
        </TouchableOpacity>

        <View className="items-center">
          <Avatar user={user} size={96} />
          <Text className="text-[#F1F5FB] text-2xl font-bold mt-4">{user.displayName || user.username}</Text>
          <Text className="text-[#91A5C0] mt-1">@{user.username}</Text>
          {user.bio ? <Text className="text-[#DCE6F4] text-center mt-3">{user.bio}</Text> : null}
        </View>

        <View className="mt-6 mb-6">{stats ? <ProfileStats stats={stats} /> : null}</View>

        <Row icon="create-outline" label="Edit profile" onPress={() => router.push('/profile-edit')} />
        <Row icon="people-outline" label="Friends" onPress={() => router.push('/friend-list' as any)} />
        <Row icon="ban-outline" label="Blocked users" onPress={() => router.push('/blocked')} />
        <Row icon="settings-outline" label="Settings" onPress={() => router.push('/settings' as any)} />

        <TouchableOpacity onPress={signOut} className="flex-row items-center justify-center gap-2 mt-6 py-4">
          <Ionicons name="log-out-outline" size={18} color="#91A5C0" />
          <Text className="text-[#91A5C0] font-semibold">Sign out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}