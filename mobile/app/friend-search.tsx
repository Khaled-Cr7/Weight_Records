import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SmallButton, UserRow } from '@/components/UserRow';
import { SocialService } from '@/services/socialService';
import type { Relation, SearchResult } from '@/services/types/social';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
const LABEL: Record<Relation, string> = {
  self: '',
  friend: 'Friends',
  outgoing: 'Sent',
  incoming: 'Accept',
  none: 'Add',
};

export default function FriendSearch() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Search 400 ms after typing stops
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setError('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const users = await SocialService.search(term);
        if (!cancelled) {
          setResults(users);
          setError('');
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof ApiError ? e.message : 'Could not search');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  const setRelation = (id: string, relation: Relation) =>
    setResults((list) => list.map((u) => (u.id === id ? { ...u, relation } : u)));

  const act = async (user: SearchResult) => {
    try {
      if (user.relation === 'none') setRelation(user.id, await SocialService.sendRequest(user.id));
      else if (user.relation === 'incoming') {
        await SocialService.accept(user.id);
        setRelation(user.id, 'friend');
      }
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Find friends" />
      <View className="px-5 mt-4">
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search by username or name"
          placeholderTextColor="#7186A1"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          className="h-14 px-4 rounded-2xl bg-[#142238] border border-[#263B55] text-[#F1F5FB] text-base"
        />
      </View>

      <FlatList
        data={results}
        keyExtractor={(u) => u.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
        ListHeaderComponent={loading ? <ActivityIndicator color="#8CB5EC" className="mb-4" /> : undefined}
        ListEmptyComponent={
          <Text className="text-[#91A5C0] text-center mt-10">
            {error || (q.trim().length < 2 ? 'Type at least 2 letters.' : loading ? '' : 'No one found.')}
          </Text>
        }
        renderItem={({ item }) => (
          <UserRow
            user={item}
            right={
              item.relation === 'friend' || item.relation === 'outgoing' ? (
                <Text className="text-[#7186A1] font-semibold text-sm ml-2">{LABEL[item.relation]}</Text>
              ) : (
                <SmallButton label={LABEL[item.relation]} onPress={() => act(item)} />
              )
            }
          />
        )}
      />
    </SafeAreaView>
  );
}