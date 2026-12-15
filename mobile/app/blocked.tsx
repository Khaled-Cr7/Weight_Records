import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SmallButton, UserRow } from '@/components/UserRow';
import { SocialService } from '@/services/socialService';
import type { BlockedRow } from '@/services/types/social';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
export default function Blocked() {
  const [rows, setRows] = useState<BlockedRow[] | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await SocialService.blocked());
    } catch (e) {
      setRows([]);
      showAlert('Error', e instanceof ApiError ? e.message : 'Could not load blocked users');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const unblock = async (id: string) => {
    try {
      await SocialService.unblock(id);
      setRows((list) => (list ? list.filter((r) => r.user.id !== id) : list));
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Blocked users" />
      {rows === null ? (
        <ActivityIndicator color="#8CB5EC" className="mt-10" />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.user.id}
          contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
          ListEmptyComponent={<Text className="text-[#91A5C0] text-center mt-10">You haven't blocked anyone.</Text>}
          renderItem={({ item }) => (
            <UserRow user={item.user} right={<SmallButton label="Unblock" tone="ghost" onPress={() => unblock(item.user.id)} />} />
          )}
        />
      )}
    </SafeAreaView>
  );
}