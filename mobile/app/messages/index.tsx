import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { SocialService } from '@/services/socialService';
import type { FriendRow } from '@/services/types/social';

// New message: pick a friend to chat with
export default function NewMessage() {
  const router = useRouter();
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [query, setQuery] = useState('');

  useFocusEffect(
    useCallback(() => {
      SocialService.overview()
        .then((o) => setFriends(o.friends))
        .catch(() => setFriends([]));
    }, [])
  );

  const q = query.trim().toLowerCase();
  const list = (friends ?? []).filter((f) => !q || f.user.username.toLowerCase().includes(q) || (f.user.displayName ?? '').toLowerCase().includes(q));

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="New message" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 h-12 mb-4">
          <Ionicons name="search" size={18} color="#7186A1" />
          <TextInput value={query} onChangeText={setQuery} placeholder="Search your friends" placeholderTextColor="#7186A1" autoCapitalize="none" className="flex-1 text-[#F1F5FB] ml-3" />
        </View>
        {friends === null ? <ActivityIndicator color="#8CB5EC" style={{ marginTop: 30 }} /> : null}
        {friends && friends.length === 0 ? <Text className="text-[#91A5C0] text-center mt-10">Add a friend first, then you can chat here.</Text> : null}
        {list.map((f) => (
          <TouchableOpacity
            key={f.user.id}
            onPress={() => router.replace({ pathname: '/messages/[userId]', params: { userId: f.user.id } } as any)}
            activeOpacity={0.8}
            className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl p-3 mb-2"
          >
            <Avatar user={f.user} size={44} />
            <View className="ml-3 flex-1">
              <Text className="text-[#F1F5FB] font-bold text-base" numberOfLines={1}>
                {f.user.displayName || f.user.username}
              </Text>
              <Text className="text-[#91A5C0] text-xs mt-0.5">@{f.user.username}</Text>
            </View>
            <Ionicons name="chatbubble-outline" size={20} color="#8CB5EC" />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}