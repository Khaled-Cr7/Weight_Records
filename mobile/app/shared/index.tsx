import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { ShareService } from '@/services/shareService';
import type { InboxItem } from '@/services/types/share';
import { plural } from '@/lib/routineFormat';

// What friends have sent you
export default function SharedInbox() {
  const router = useRouter();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      ShareService.inbox()
        .then((r) => {
          setItems(r.items);
          setError('');
        })
        .catch((e) => {
          setItems((cur) => cur ?? []);
          setError(e instanceof Error ? e.message : 'Could not load shared items');
        });
    }, [])
  );

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Shared with you" />
      {items === null ? (
        <ActivityIndicator color="#8CB5EC" className="mt-10" />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
          ListEmptyComponent={
            <Text className={`text-center mt-10 ${error ? 'text-[#F2A0A0]' : 'text-[#91A5C0]'}`}>
              {error || 'Nothing yet. When a friend shares a program or routine with you, it shows up here.'}
            </Text>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push({ pathname: '/shared/[id]', params: { id: item.id } })}
              className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl p-3 mb-2"
            >
              <Avatar user={item.sender} size={44} />
              <View className="ml-3 flex-1">
                <Text className="text-[#F1F5FB] font-bold text-base" numberOfLines={1}>
                  {item.title}
                </Text>
                <Text className="text-[#91A5C0] text-xs mt-0.5" numberOfLines={1}>
                  {item.kind === 'PROGRAM' ? `Program · ${plural(item.routineCount, 'routine')}` : 'Routine'} · from{' '}
                  {item.sender.displayName || item.sender.username}
                </Text>
              </View>
              {item.saved ? (
                <Ionicons name="checkmark-circle" size={22} color="#5BD6A0" />
              ) : (
                <View className="bg-[#719AD1] px-3 py-1 rounded-full">
                  <Text className="text-[#0B1422] text-xs font-bold">NEW</Text>
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}