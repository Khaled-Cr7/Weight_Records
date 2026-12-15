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
// Everyone you are friends with, plus the requests you sent
export default function Friends() {
  const router = useRouter();
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await SocialService.overview());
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
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader
        title="Friends"
        right={
          <TouchableOpacity onPress={() => router.push('/friend-search')} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#719AD1] items-center justify-center">
            <Ionicons name="person-add" size={18} color="#0B1422" />
          </TouchableOpacity>
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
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
        {!data && !error ? <ActivityIndicator color="#8CB5EC" style={{ marginTop: 40 }} /> : null}
        {error ? <Text className="text-[#F2A0A0]">{error}</Text> : null}

        {data && data.friends.length > 0 ? (
          <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 h-12 mb-4">
            <Ionicons name="search" size={18} color="#7186A1" />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search your friends" placeholderTextColor="#7186A1" autoCapitalize="none" className="flex-1 text-[#F1F5FB] ml-3" />
          </View>
        ) : null}

        {data ? <Text className="text-[#91A5C0] text-xs font-semibold mb-3">{data.friends.length} {data.friends.length === 1 ? 'FRIEND' : 'FRIENDS'}</Text> : null}

        {data && data.friends.length === 0 ? (
          <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-6">
            <Text className="text-[#F1F5FB] font-bold text-lg">No friends yet</Text>
            <Text className="text-[#91A5C0] mt-2">Search a username to add your first training partner.</Text>
            <TouchableOpacity onPress={() => router.push('/friend-search')} className="mt-4 self-start bg-[#719AD1] px-5 py-3 rounded-full">
              <Text className="text-[#0B1422] font-bold">Find friends</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {friends.map((row) => (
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
        ))}
        {data && data.friends.length > 0 && friends.length === 0 ? <Text className="text-[#91A5C0] text-center mt-6">No friend matches "{query}".</Text> : null}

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
      </ScrollView>
    </SafeAreaView>
  );
}