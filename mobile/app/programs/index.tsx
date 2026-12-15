import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ProgramWideCard } from '@/components/ui/Design';
import { ProgramService } from '@/services/programService';
import type { ProgramSummary } from '@/services/types/program';

import { C } from '@/lib/theme';
const VISIBLE_CARDS = 4; // this many cards fill the screen; more programs scroll
const GAP = 12;
const MIN_CARD_HEIGHT = 150;

export default function ExplorePrograms() {
  const router = useRouter();

  const [programs, setPrograms] = useState<ProgramSummary[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [search, setSearch] = useState('');
  const [listHeight, setListHeight] = useState(0);

  const load = useCallback(() => {
    setStatus('loading');
    ProgramService.list()
      .then((data) => {
        setPrograms(data.readyMade);
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const text = search.trim().toLowerCase();
    if (!text) return programs;
    return programs.filter(
      (program) =>
        program.name.toLowerCase().includes(text) ||
        (program.description ?? '').toLowerCase().includes(text)
    );
  }, [programs, search]);

  // Cards share the free height so four of them fill the screen
  const cardHeight =
    listHeight > 0
      ? Math.max(MIN_CARD_HEIGHT, Math.floor((listHeight - GAP * VISIBLE_CARDS) / VISIBLE_CARDS))
      : 160;

  const openProgram = (id: string) => {
    router.push({ pathname: '/programs/[id]', params: { id } } as any);
  };

  const renderCard = ({ item }: { item: ProgramSummary }) => (
    <ProgramWideCard program={item} height={cardHeight} onPress={() => openProgram(item.id)} />
  );

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title="Explore Programs" />

      {/* Search */}
      <View className="mx-5 mt-4 mb-3 h-12 bg-th-card border border-th-line rounded-xl flex-row items-center px-4">
        <Ionicons name="search-outline" size={18} color={C.dim} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search programs"
          placeholderTextColor={C.dim}
          autoCorrect={false}
          returnKeyType="search"
          className="flex-1 ml-3 text-th-text"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color={C.dim} />
          </TouchableOpacity>
        )}
      </View>

      <View className="flex-1" onLayout={(event) => setListHeight(event.nativeEvent.layout.height)}>
        {status === 'loading' ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={C.accent} />
          </View>
        ) : status === 'error' ? (
          <View className="flex-1 items-center justify-center px-8">
            <Text className="text-th-muted text-center">Couldn't load programs.</Text>
            <TouchableOpacity
              onPress={load}
              className="bg-th-primary h-11 px-6 rounded-xl items-center justify-center mt-4"
            >
              <Text className="text-th-ink font-bold">Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={visible}
            keyExtractor={(item) => item.id}
            renderItem={renderCard}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerClassName="px-5"
            ListEmptyComponent={
              <Text className="text-th-muted text-center mt-10">
                {search.trim() ? 'No programs match your search.' : 'No programs yet.'}
              </Text>
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}