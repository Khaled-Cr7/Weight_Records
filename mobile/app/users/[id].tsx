import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { ProfileStats } from '@/components/ProfileStats';
import { SocialService } from '@/services/socialService';
import type { Relation, UserProfile } from '@/services/types/social';
import { ApiError } from '@/lib/api';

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
      Alert.alert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const confirm = (title: string, message: string, confirmLabel: string, task: () => Promise<unknown>, after?: () => void) =>
    Alert.alert(title, message, [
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
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader />
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }}>
        <View className="items-center">
          <Avatar user={user} size={96} />
          <Text className="text-[#F1F5FB] text-2xl font-bold mt-4">{name}</Text>
          <Text className="text-[#91A5C0] mt-1">@{user.username}</Text>
          {user.bio ? <Text className="text-[#DCE6F4] text-center mt-3">{user.bio}</Text> : null}
        </View>

        <View className="mt-6">
          {stats ? (
            <ProfileStats stats={stats} />
          ) : (
            <View className="bg-[#142238] border border-[#263B55] rounded-2xl p-4">
              <Text className="text-[#91A5C0] text-center">Become friends to see {name}'s training stats.</Text>
            </View>
          )}
        </View>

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