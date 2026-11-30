import React, { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { MessageService } from '@/services/messageService';
import { SocialService } from '@/services/socialService';
import type { ConversationItem } from '@/services/types/message';
import type { FriendRow } from '@/services/types/social';
import { listTime } from '@/lib/chatFormat';
import { ApiError } from '@/lib/api';

export default function Messages() {
  const router = useRouter();
  const [chats, setChats] = useState<ConversationItem[] | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, o] = await Promise.all([MessageService.conversations(), SocialService.overview()]);
      setChats(c.items);
      setFriends(o.friends);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your messages');
    }
  }, []);

  // Refresh when the screen opens and every few seconds while it is open
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void load(), 8000);
      return () => clearInterval(timer);
    }, [load])
  );

  const open = (userId: string) => router.push({ pathname: '/messages/[userId]', params: { userId } } as any);
  const talking = new Set((chats ?? []).map((c) => c.user.id));
  const others = friends.filter((f) => !talking.has(f.user.id));

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Messages" />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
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
        {!chats && !error ? <ActivityIndicator color="#8CB5EC" style={{ marginTop: 40 }} /> : null}
        {error ? <Text className="text-[#F2A0A0]">{error}</Text> : null}

        {chats && chats.length === 0 ? (
          <View className="items-center py-10">
            <Ionicons name="chatbubbles-outline" size={44} color="#344C66" />
            <Text className="text-[#F1F5FB] font-bold text-lg mt-3">No chats yet</Text>
            <Text className="text-[#91A5C0] text-center mt-1">
              {friends.length > 0 ? 'Pick a friend below to say hi.' : 'Add a friend first, then you can chat here.'}
            </Text>
          </View>
        ) : null}

        {chats?.map((c) => (
          <TouchableOpacity key={c.user.id} onPress={() => open(c.user.id)} activeOpacity={0.8} className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl p-3 mb-2">
            <Avatar user={c.user} size={50} />
            <View className="flex-1 ml-3">
              <View className="flex-row items-center">
                <Text className="text-[#F1F5FB] font-bold text-base flex-1" numberOfLines={1}>
                  {c.user.displayName || c.user.username}
                </Text>
                {c.lastMessage ? <Text className={`text-xs ml-2 ${c.unread > 0 ? 'text-[#8CB5EC] font-bold' : 'text-[#7186A1]'}`}>{listTime(c.lastMessage.createdAt)}</Text> : null}
              </View>
              <View className="flex-row items-center mt-1">
                <Text className={`text-sm flex-1 ${c.unread > 0 ? 'text-[#F1F5FB] font-semibold' : 'text-[#91A5C0]'}`} numberOfLines={1}>
                  {c.lastMessage?.preview ?? ''}
                </Text>
                {c.unread > 0 ? (
                  <View className="bg-[#719AD1] min-w-[22px] h-[22px] px-1.5 rounded-full items-center justify-center ml-2">
                    <Text className="text-[#0B1422] text-xs font-extrabold">{c.unread}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </TouchableOpacity>
        ))}

        {others.length > 0 ? (
          <View className="mt-6">
            <Text className="text-[#91A5C0] text-xs font-semibold mb-3">START A CHAT</Text>
            {others.map((f) => (
              <TouchableOpacity key={f.user.id} onPress={() => open(f.user.id)} activeOpacity={0.8} className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl p-3 mb-2">
                <Avatar user={f.user} size={42} />
                <Text className="text-[#F1F5FB] font-semibold text-base ml-3 flex-1" numberOfLines={1}>
                  {f.user.displayName || f.user.username}
                </Text>
                <Ionicons name="chatbubble-outline" size={20} color="#8CB5EC" />
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}