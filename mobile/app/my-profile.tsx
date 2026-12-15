import React, { useCallback, useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { IconBubble, SectionTitle } from '@/components/ui/Design';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/store/auth';
import { Avatar } from '@/components/Avatar';
import { ProfileStats } from '@/components/ProfileStats';
import { SocialService } from '@/services/socialService';
import type { ProfileStats as Stats } from '@/services/types/social';

import { C } from '@/lib/theme';
import { bannerColors } from '@/lib/banner';
import { showAlert } from '@/components/ui/Dialog';
function Row({ icon, label, hint, onPress, last }: { icon: keyof typeof Ionicons.glyphMap; label: string; hint?: string; onPress: () => void; last?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} className={`flex-row items-center px-4 py-3.5 ${last ? '' : 'border-b border-th-line'}`}>
      <IconBubble icon={icon} size={36} />
      <View className="flex-1 ml-3">
        <Text className="text-th-text font-semibold text-base">{label}</Text>
        {hint ? <Text className="text-th-dim text-xs mt-0.5">{hint}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.dim} />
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
    <SafeAreaView className="flex-1 bg-th-bg" edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        {/* Banner with the avatar sitting on its bottom edge */}
        <LinearGradient colors={bannerColors(user.bannerKey)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 130, borderRadius: 28, overflow: 'hidden', padding: 14 }}>
                    <View className="flex-row justify-between">
            <TouchableOpacity onPress={() => router.back()} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-black/25 items-center justify-center">
              <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => router.push('/settings' as any)} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-black/25 items-center justify-center">
              <Ionicons name="settings-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </LinearGradient>

        <View className="items-center" style={{ marginTop: -50 }}>
          <View className="rounded-full p-1 bg-th-bg">
            <Avatar user={user} size={96} />
          </View>
          <Text className="text-th-text text-2xl font-extrabold mt-3">{user.displayName || user.username}</Text>
          <Text className="text-th-accent font-semibold mt-0.5">@{user.username}</Text>
          {user.bio ? <Text className="text-th-text2 text-center mt-3 px-4">{user.bio}</Text> : null}
        </View>

        <View className="mt-6 mb-2">{stats ? <ProfileStats stats={stats} /> : null}</View>

        <SectionTitle title="Account" />
        <View className="bg-th-card border border-th-line rounded-3xl overflow-hidden">
          <Row icon="create-outline" label="Edit profile" hint="Name, photo and bio" onPress={() => router.push('/profile-edit')} />
          <Row icon="people-outline" label="Friends" hint="Your friends and requests" onPress={() => router.push('/friend-list' as any)} />
          <Row icon="ban-outline" label="Blocked users" onPress={() => router.push('/blocked')} />
          <Row icon="settings-outline" label="Settings" hint="Units, password and more" onPress={() => router.push('/settings' as any)} last />
        </View>

        <TouchableOpacity
          onPress={() =>
            showAlert('Sign out?', 'You can sign back in at any time.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
            ])
          }
          activeOpacity={0.85} className="flex-row items-center justify-center gap-2 mt-5 h-12 rounded-2xl border border-th-redbg">
          <Ionicons name="log-out-outline" size={18} color={C.red} />
          <Text className="text-th-red font-semibold">Sign out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}