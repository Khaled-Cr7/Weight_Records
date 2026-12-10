import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { SocialService } from '@/services/socialService';
import { ShareService } from '@/services/shareService';
import type { FriendRow } from '@/services/types/social';
import type { ShareKind } from '@/services/types/share';
import { ApiError } from '@/lib/api';

// Pick friends to send one of your programs or routines to
export default function Share() {
  const { kind, id, name } = useLocalSearchParams<{ kind: ShareKind; id: string; name: string }>();
  const router = useRouter();
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  useFocusEffect(
    useCallback(() => {
      SocialService.overview()
        .then((o) => setFriends(o.friends))
        .catch((e) => {
          setFriends([]);
          Alert.alert('Error', e instanceof ApiError ? e.message : 'Could not load your friends');
        });
    }, [])
  );

  const toggle = (userId: string) =>
    setPicked((list) => (list.includes(userId) ? list.filter((x) => x !== userId) : [...list, userId]));

  const send = async () => {
    setSending(true);
    try {
      await ShareService.send(kind, id, picked);
      Alert.alert('Sent', `"${name}" was sent to ${picked.length} ${picked.length === 1 ? 'friend' : 'friends'}.`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e) {
      Alert.alert('Could not share', e instanceof ApiError ? e.message : 'Something went wrong');
      setSending(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Share" />
      <Text className="text-[#91A5C0] px-5 mt-3" numberOfLines={2}>
        Send a copy of "{name}" to your friends. They can add it to their own library.
      </Text>

      {friends === null ? (
        <ActivityIndicator color="#8CB5EC" className="mt-10" />
      ) : (
        <FlatList
          data={friends}
          keyExtractor={(f) => f.user.id}
          contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
          ListEmptyComponent={<Text className="text-[#91A5C0] text-center mt-10">Add some friends first (Social tab).</Text>}
          renderItem={({ item }) => {
            const on = picked.includes(item.user.id);
            return (
              <TouchableOpacity
                onPress={() => toggle(item.user.id)}
                activeOpacity={0.8}
                className={`flex-row items-center rounded-2xl p-3 mb-2 border ${on ? 'bg-[#192C46] border-[#719AD1]' : 'bg-[#142238] border-[#263B55]'}`}
              >
                <Avatar user={item.user} size={44} />
                <View className="ml-3 flex-1">
                  <Text className="text-[#F1F5FB] font-bold text-base" numberOfLines={1}>
                    {item.user.displayName || item.user.username}
                  </Text>
                  <Text className="text-[#91A5C0] text-xs mt-0.5">@{item.user.username}</Text>
                </View>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? '#5BD6A0' : '#7186A1'} />
              </TouchableOpacity>
            );
          }}
        />
      )}

      <View className="absolute left-0 right-0 bottom-0 px-5 pb-8 pt-3 bg-[#0B1422]">
        <TouchableOpacity
          onPress={send}
          disabled={picked.length === 0 || sending}
          activeOpacity={0.8}
          className={`h-14 rounded-2xl bg-[#719AD1] items-center justify-center ${picked.length === 0 || sending ? 'opacity-40' : ''}`}
        >
          <Text className="text-[#0B1422] font-bold text-base">
            {sending ? 'Sending...' : picked.length ? `Send to ${picked.length}` : 'Choose friends'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}