import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { GRADIENTS } from '@/components/ui/Design';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { ProfileStats } from '@/components/ProfileStats';
import { KINDS, timeLeft } from '@/lib/challengeFormat';
import { SocialService } from '@/services/socialService';
import type { Relation, UserProfile } from '@/services/types/social';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
function Action({ label, onPress, tone = 'primary', disabled }: { label: string; onPress: () => void; tone?: 'primary' | 'ghost' | 'danger'; disabled?: boolean }) {
  const style =
    tone === 'primary' ? 'bg-[#719AD1]' : tone === 'danger' ? 'bg-[#142238] border border-[#7A3B3B]' : 'bg-[#192C46] border border-[#344C66]';
  const text = tone === 'primary' ? 'text-[#0B1422]' : tone === 'danger' ? 'text-[#F2A0A0]' : 'text-[#DCE6F4]';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      className={`h-12 rounded-2xl items-center justify-center mt-3 ${style} ${disabled ? 'opacity-50' : ''}`}
    >
      <Text className={`font-bold text-base ${text}`}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function UserProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setProfile(await SocialService.profile(String(id)));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this profile');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const run = async (task: () => Promise<unknown>, relation?: Relation) => {
    setBusy(true);
    try {
      await task();
      if (relation && profile) setProfile({ ...profile, relation, stats: relation === 'friend' ? profile.stats : null });
      await load();
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const confirm = (title: string, message: string, confirmLabel: string, task: () => Promise<unknown>, after?: () => void) =>
    showAlert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: confirmLabel,
        style: 'destructive',
        onPress: async () => {
          await run(task);
          after?.();
        },
      },
    ]);

  if (!profile) {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center px-8">
          {error ? <Text className="text-[#F2A0A0] text-center">{error}</Text> : <ActivityIndicator color="#8CB5EC" />}
        </View>
      </SafeAreaView>
    );
  }

  const { user, relation, stats } = profile;
  const name = user.displayName || user.username;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        {/* Banner with the avatar sitting on its bottom edge */}
        <LinearGradient colors={GRADIENTS.indigo} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 130, borderRadius: 28, overflow: 'hidden', padding: 14 }}>
                    <TouchableOpacity onPress={() => router.back()} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-black/25 items-center justify-center">
            <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </LinearGradient>

        <View className="items-center" style={{ marginTop: -50 }}>
          <View className="rounded-full p-1 bg-[#0B1422]">
            <Avatar user={user} size={96} />
          </View>
          <Text className="text-[#F1F5FB] text-2xl font-extrabold mt-3">{name}</Text>
          <Text className="text-[#8CB5EC] font-semibold mt-0.5">@{user.username}</Text>
          {relation === 'friend' ? (
            <View className="flex-row items-center bg-[#1D3558] border border-[#2F5185] rounded-full px-3 py-1 mt-2">
              <Ionicons name="checkmark-circle" size={13} color="#8CB5EC" />
              <Text className="text-[#8CB5EC] text-xs font-bold ml-1">Friends</Text>
            </View>
          ) : null}
          {user.bio ? <Text className="text-[#DCE6F4] text-center mt-3 px-4">{user.bio}</Text> : null}
        </View>

        <View className="mt-6">
          {stats ? (
            <ProfileStats stats={stats} />
          ) : (
            <View className="bg-[#142238] border border-dashed border-[#344C66] rounded-2xl p-5 items-center">
              <Ionicons name="lock-closed-outline" size={22} color="#7186A1" />
              <Text className="text-[#91A5C0] text-center mt-2">Become friends to see {name}'s training stats.</Text>
            </View>
          )}
        </View>

        {relation === 'friend' && profile.sharedChallenges && profile.sharedChallenges.length > 0 ? (
          <View className="mt-6">
            <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mb-3">CHALLENGES TOGETHER ({profile.sharedChallenges.length})</Text>
            {profile.sharedChallenges.map((c) => {
              const look = KINDS[c.kind];
              return (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: c.id } } as any)}
                  activeOpacity={0.85}
                  className={`flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl p-3 mb-2 ${c.ended ? 'opacity-60' : ''}`}
                >
                  <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={look.icon} size={20} color="#FFFFFF" />
                  </LinearGradient>
                  <View className="flex-1 ml-3">
                    <Text className="text-[#F1F5FB] font-bold" numberOfLines={1}>{c.name}</Text>
                    <Text style={{ color: look.accent }} className="text-xs font-semibold mt-0.5">{c.ended ? 'Finished' : timeLeft(c.endAt)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#7186A1" />
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        <View className="mt-4">
          {relation === 'none' ? <Action label="Add friend" disabled={busy} onPress={() => run(() => SocialService.sendRequest(user.id))} /> : null}
          {relation === 'outgoing' ? (
            <Action label="Cancel request" tone="ghost" disabled={busy} onPress={() => run(() => SocialService.removeRequest(user.id))} />
          ) : null}
          {relation === 'incoming' ? (
            <>
              <Action label="Accept request" disabled={busy} onPress={() => run(() => SocialService.accept(user.id))} />
              <Action label="Decline" tone="ghost" disabled={busy} onPress={() => run(() => SocialService.removeRequest(user.id))} />
            </>
          ) : null}
          {relation === 'friend' ? (
            <Action label="Message" disabled={busy} onPress={() => router.push({ pathname: '/messages/[userId]', params: { userId: user.id } } as any)} />
          ) : null}
          {relation === 'friend' ? (
            <Action
              label="Remove friend"
              tone="ghost"
              disabled={busy}
              onPress={() => confirm('Remove friend?', `${name} will be removed from your friends.`, 'Remove', () => SocialService.unfriend(user.id))}
            />
          ) : null}
          <Action
            label="Block"
            tone="danger"
            disabled={busy}
            onPress={() =>
              confirm('Block this user?', `${name} won't be able to find you or see your profile. Any friendship is removed.`, 'Block', () => SocialService.block(user.id), () =>
                router.back()
              )
            }
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}