import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { SocialService } from '@/services/socialService';
import type { FriendsOverview } from '@/services/types/social';
import { SmallButton, UserRow } from '@/components/UserRow';
import { ShareService } from '@/services/shareService';
import { ChallengeService } from '@/services/challengeService';
import { MessageService } from '@/services/messageService';
import { ApiError } from '@/lib/api';

export default function Social() {
  const router = useRouter();
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(0);
  const [challengeInvites, setChallengeInvites] = useState(0);
  const [activeChallenges, setActiveChallenges] = useState(0);
  const [pendingLifts, setPendingLifts] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);

  const load = useCallback(async () => {
    try {
      setData(await SocialService.overview());
      ShareService.inbox().then((r) => setUnsaved(r.unsaved)).catch(() => {});
      ChallengeService.list()
        .then((r) => {
          setChallengeInvites(r.invites.length);
          setActiveChallenges(r.active.length);
        })
        .catch(() => {});
      MessageService.unread()
        .then(setUnreadChats)
        .catch(() => {});
      ChallengeService.pending()
        .then((items) => setPendingLifts(items.length))
        .catch(() => {});
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your friends');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const answer = async (userId: string, accept: boolean) => {
    setBusyId(userId);
    try {
      if (accept) await SocialService.accept(userId);
      else await SocialService.removeRequest(userId);
      await load();
    } catch (e) {
      Alert.alert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusyId(null);
    }
  };

  const cancel = async (userId: string) => {
    setBusyId(userId);
    try {
      await SocialService.removeRequest(userId);
      await load();
    } catch (e) {
      Alert.alert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor="#8CB5EC"
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View className="flex-row items-center">
          <View className="flex-1">
            <Text className="text-[#F1F5FB] text-3xl font-bold">Social</Text>
            <Text className="text-[#91A5C0] mt-2">Train together. Grow stronger.</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/friend-search')}
            activeOpacity={0.8}
            className="w-12 h-12 rounded-full bg-[#719AD1] items-center justify-center"
          >
            <Ionicons name="person-add" size={22} color="#0B1422" />
          </TouchableOpacity>
        </View>

        {!data && !error ? <ActivityIndicator color="#8CB5EC" className="mt-10" /> : null}
        {error ? <Text className="text-[#F2A0A0] mt-6">{error}</Text> : null}

        {data ? (
          <TouchableOpacity
            onPress={() => router.push('/messages' as any)}
            activeOpacity={0.8}
            className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 py-4 mt-8"
          >
            <Ionicons name="chatbubbles-outline" size={20} color="#8CB5EC" />
            <Text className="text-[#F1F5FB] font-semibold text-base ml-3 flex-1">Messages</Text>
            {unreadChats > 0 ? (
              <View className="bg-[#719AD1] min-w-[24px] h-6 px-2 rounded-full items-center justify-center mr-2">
                <Text className="text-[#0B1422] text-xs font-bold">{unreadChats}</Text>
              </View>
            ) : null}
            <Ionicons name="chevron-forward" size={18} color="#7186A1" />
          </TouchableOpacity>
        ) : null}

        {data ? (
          <TouchableOpacity
            onPress={() => router.push('/shared')}
            activeOpacity={0.8}
            className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 py-4 mt-3"
          >
            <Ionicons name="gift-outline" size={20} color="#8CB5EC" />
            <Text className="text-[#F1F5FB] font-semibold text-base ml-3 flex-1">Shared with you</Text>
            {unsaved > 0 ? (
              <View className="bg-[#719AD1] min-w-[24px] h-6 px-2 rounded-full items-center justify-center mr-2">
                <Text className="text-[#0B1422] text-xs font-bold">{unsaved}</Text>
              </View>
            ) : null}
            <Ionicons name="chevron-forward" size={18} color="#7186A1" />
          </TouchableOpacity>
        ) : null}

        {data && data.incoming.length > 0 ? (
          <View className="mt-8">
            <Text className="text-[#91A5C0] text-xs font-semibold mb-3">
              REQUESTS ({data.incoming.length})
            </Text>
            {data.incoming.map((row) => (
              <UserRow
                key={row.user.id}
                user={row.user}
                right={
                  <View className="flex-row">
                    <SmallButton label="Decline" tone="ghost" disabled={busyId === row.user.id} onPress={() => answer(row.user.id, false)} />
                    <SmallButton label="Accept" disabled={busyId === row.user.id} onPress={() => answer(row.user.id, true)} />
                  </View>
                }
              />
            ))}
          </View>
        ) : null}

        {data ? (
          <View className="mt-8">
            <Text className="text-[#91A5C0] text-xs font-semibold mb-3">FRIENDS ({data.friends.length})</Text>
            {data.friends.length === 0 ? (
              <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-6">
                <Text className="text-[#F1F5FB] font-bold text-lg">No friends yet</Text>
                <Text className="text-[#91A5C0] mt-2">Search a username to add your first training partner.</Text>
                <TouchableOpacity
                  onPress={() => router.push('/friend-search')}
                  className="mt-4 self-start bg-[#719AD1] px-5 py-3 rounded-full"
                >
                  <Text className="text-[#0B1422] font-bold">Find friends</Text>
                </TouchableOpacity>
              </View>
            ) : (
              data.friends.map((row) => (
                <UserRow
                  key={row.user.id}
                  user={row.user}
                  right={
                    <TouchableOpacity
                      onPress={() => router.push({ pathname: '/messages/[userId]', params: { userId: row.user.id } } as any)}
                      activeOpacity={0.8}
                      className="w-10 h-10 rounded-full bg-[#192C46] border border-[#344C66] items-center justify-center ml-2"
                    >
                      <Ionicons name="chatbubble-outline" size={18} color="#8CB5EC" />
                    </TouchableOpacity>
                  }
                />
              ))
            )}
          </View>
        ) : null}

        {data && data.outgoing.length > 0 ? (
          <View className="mt-8">
            <Text className="text-[#91A5C0] text-xs font-semibold mb-3">SENT ({data.outgoing.length})</Text>
            {data.outgoing.map((row) => (
              <UserRow
                key={row.user.id}
                user={row.user}
                subtitle="Waiting for a reply"
                right={<SmallButton label="Cancel" tone="ghost" disabled={busyId === row.user.id} onPress={() => cancel(row.user.id)} />}
              />
            ))}
          </View>
        ) : null}

        <TouchableOpacity onPress={() => router.push('/leaderboard' as any)} activeOpacity={0.88} className="mt-8">
          <LinearGradient colors={['#8A6A10', '#D08A22']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, padding: 22, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: -14, bottom: -24, opacity: 0.2 }}>
              <Ionicons name="podium" size={150} color="#FFFFFF" />
            </View>
            <View className="flex-row items-center">
              <Text className="text-white text-2xl font-extrabold flex-1">Friends leaderboard</Text>
              <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
            </View>
            <Text className="text-white/90 mt-2 pr-16">Volume, lifts, streaks and days trained. See where you rank among your friends.</Text>
          </LinearGradient>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push('/challenges' as any)} activeOpacity={0.88} className="mt-4">
          <LinearGradient colors={['#2B4C9B', '#7A3FA8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, padding: 22, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: -14, bottom: -24, opacity: 0.18 }}>
              <Ionicons name="trophy" size={150} color="#FFFFFF" />
            </View>
            <View className="flex-row items-center">
              <Text className="text-white text-2xl font-extrabold flex-1">Challenges</Text>
              {challengeInvites + pendingLifts > 0 ? (
                <View className="bg-white min-w-[26px] h-6 px-2 rounded-full items-center justify-center mr-2">
                  <Text className="text-[#2B4C9B] text-xs font-extrabold">{challengeInvites + pendingLifts}</Text>
                </View>
              ) : null}
              <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
            </View>
            <Text className="text-white/90 mt-2 pr-16">
              {activeChallenges > 0
                ? `${activeChallenges} active. Streaks, lift races and team goals with your friends.`
                : 'Streaks, lift races, team goals and more. Start one with your friends.'}
            </Text>
          </LinearGradient>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}