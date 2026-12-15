import React, { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SmallButton, UserRow } from '@/components/UserRow';
import { SocialService } from '@/services/socialService';
import type { FriendsOverview } from '@/services/types/social';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
import { useAuth } from '@/store/auth';
import { friendsSeenAt, markFriendsSeen, newlyAccepted } from '@/lib/friendUpdates';
import type { FriendRow } from '@/services/types/social';
import { C } from '@/lib/theme';
// Everyone you are friends with, plus the requests you sent
export default function Friends() {
  const router = useRouter();
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<FriendRow[]>([]);
  const myId = useAuth((s) => s.user?.id);

  const load = useCallback(async () => {
    try {
      const overview = await SocialService.overview();
      setData(overview);
      // Point out requests that were accepted since the list was last opened, then mark them as seen
      if (myId) {
        const fresh = newlyAccepted(overview, await friendsSeenAt(myId));
        if (fresh.length > 0) setAccepted((prev) => [...prev, ...fresh.filter((f) => !prev.some((p) => p.user.id === f.user.id))]);
        await markFriendsSeen(myId);
      }
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your friends');
    }
  }, [myId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const cancel = async (userId: string) => {
    setBusyId(userId);
    try {
      await SocialService.removeRequest(userId);
      await load();
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusyId(null);
    }
  };

  const q = query.trim().toLowerCase();
  const friends = (data?.friends ?? []).filter((f) => !q || f.user.username.toLowerCase().includes(q) || (f.user.displayName ?? '').toLowerCase().includes(q));

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader
        title="Friends"
        right={
          <TouchableOpacity onPress={() => router.push('/friend-search')} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-th-primary items-center justify-center">
            <Ionicons name="person-add" size={18} color={C.ink} />
          </TouchableOpacity>
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={C.accent}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {!data && !error ? <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} /> : null}
        {error ? <Text className="text-th-red">{error}</Text> : null}

        {data && data.friends.length > 0 ? (
          <View className="flex-row items-center bg-th-card border border-th-line rounded-2xl px-4 h-12 mb-4">
            <Ionicons name="search" size={18} color={C.dim} />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search your friends" placeholderTextColor={C.dim} autoCapitalize="none" className="flex-1 text-th-text ml-3" />
          </View>
        ) : null}

        {accepted.length > 0 ? (
          <View className="bg-th-greenbg border border-th-greenline rounded-2xl p-4 mb-4 flex-row items-center">
            <Ionicons name="person-add" size={20} color={C.green} />
            <Text className="text-th-text flex-1 ml-3">
              {accepted.map((f) => f.user.displayName || f.user.username).join(', ')} accepted your friend request.
            </Text>
          </View>
        ) : null}

        {data ? <Text className="text-th-muted text-xs font-semibold mb-3">{data.friends.length} {data.friends.length === 1 ? 'FRIEND' : 'FRIENDS'}</Text> : null}

        {data && data.friends.length === 0 ? (
          <View className="bg-th-card border border-th-line rounded-3xl p-6">
            <Text className="text-th-text font-bold text-lg">No friends yet</Text>
            <Text className="text-th-muted mt-2">Search a username to add your first training partner.</Text>
            <TouchableOpacity onPress={() => router.push('/friend-search')} className="mt-4 self-start bg-th-primary px-5 py-3 rounded-full">
              <Text className="text-th-ink font-bold">Find friends</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {friends.map((row) => (
          <UserRow
            key={row.user.id}
            user={row.user}
            subtitle={accepted.some((a) => a.user.id === row.user.id) ? 'New friend · accepted your request' : undefined}
            right={
              <TouchableOpacity
                onPress={() => router.push({ pathname: '/messages/[userId]', params: { userId: row.user.id } } as any)}
                activeOpacity={0.8}
                className="w-10 h-10 rounded-full bg-th-card2 border border-th-line2 items-center justify-center ml-2"
              >
                <Ionicons name="chatbubble-outline" size={18} color={C.accent} />
              </TouchableOpacity>
            }
          />
        ))}
        {data && data.friends.length > 0 && friends.length === 0 ? <Text className="text-th-muted text-center mt-6">No friend matches "{query}".</Text> : null}

        {data && data.outgoing.length > 0 ? (
          <View className="mt-8">
            <Text className="text-th-muted text-xs font-semibold mb-3">SENT ({data.outgoing.length})</Text>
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
      </ScrollView>
    </SafeAreaView>
  );
}