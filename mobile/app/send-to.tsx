import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { SocialService } from '@/services/socialService';
import { MessageService } from '@/services/messageService';
import type { FriendRow } from '@/services/types/social';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
// Pick friends to forward a chat message to, or to send an exercise to
export default function SendTo() {
  const { mode, messageId, exerciseId, name } = useLocalSearchParams<{ mode: 'forward' | 'exercise'; messageId?: string; exerciseId?: string; name?: string }>();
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
          showAlert('Error', e instanceof ApiError ? e.message : 'Could not load your friends');
        });
    }, [])
  );

  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const send = async () => {
    setSending(true);
    try {
      if (mode === 'forward' && messageId) await MessageService.forward(messageId, picked);
      else if (exerciseId) for (const id of picked) await MessageService.sendExercise(id, exerciseId);
      router.back();
    } catch (e) {
      showAlert('Not sent', e instanceof ApiError ? e.message : 'Something went wrong');
      setSending(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title={mode === 'forward' ? 'Forward to' : 'Send to'} />
      {mode === 'exercise' && name ? (
        <Text className="text-th-muted px-5 mt-3" numberOfLines={2}>
          Send "{name}" to your friends in chat.
        </Text>
      ) : null}

      {friends === null ? (
        <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={friends}
          keyExtractor={(f) => f.user.id}
          contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
          ListEmptyComponent={<Text className="text-th-muted text-center mt-10">Add some friends first.</Text>}
          renderItem={({ item }) => {
            const on = picked.includes(item.user.id);
            return (
              <TouchableOpacity
                onPress={() => toggle(item.user.id)}
                activeOpacity={0.8}
                className={`flex-row items-center rounded-2xl p-3 mb-2 border ${on ? 'bg-th-card2 border-th-primary' : 'bg-th-card border-th-line'}`}
              >
                <Avatar user={item.user} size={44} />
                <View className="ml-3 flex-1">
                  <Text className="text-th-text font-bold text-base" numberOfLines={1}>
                    {item.user.displayName || item.user.username}
                  </Text>
                  <Text className="text-th-muted text-xs mt-0.5">@{item.user.username}</Text>
                </View>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? C.green : C.dim} />
              </TouchableOpacity>
            );
          }}
        />
      )}

      <View className="absolute left-0 right-0 bottom-0 px-5 pb-8 pt-3 bg-th-bg">
        <TouchableOpacity
          onPress={send}
          disabled={picked.length === 0 || sending}
          activeOpacity={0.8}
          className={`h-14 rounded-2xl bg-th-primary items-center justify-center ${picked.length === 0 || sending ? 'opacity-40' : ''}`}
        >
          <Text className="text-th-ink font-bold text-base">{sending ? 'Sending...' : picked.length ? `Send to ${picked.length}` : 'Choose friends'}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}