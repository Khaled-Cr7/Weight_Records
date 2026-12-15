import React, { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SmallButton } from '@/components/UserRow';
import { ChallengeCard } from '@/components/challenge/ChallengeCard';
import { PendingClaims } from '@/components/challenge/PendingClaims';
import { ChallengeService } from '@/services/challengeService';
import type { ChallengeList } from '@/services/types/challenge';
import { KIND_ORDER, KINDS } from '@/lib/challengeFormat';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
function SectionTitle({ text, count }: { text: string; count?: number }) {
  return (
    <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mb-3">
      {text}
      {count !== undefined ? ` (${count})` : ''}
    </Text>
  );
}

export default function Challenges() {
  const router = useRouter();
  const [data, setData] = useState<ChallengeList | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await ChallengeService.list());
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load challenges');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const answer = async (id: string, join: boolean) => {
    try {
      if (join) await ChallengeService.join(id);
      else await ChallengeService.decline(id);
      await load();
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  const open = (id: string) => router.push({ pathname: '/challenges/[id]', params: { id } } as any);
  const newChallenge = () => router.push('/challenges/new' as any);

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader
        title="Challenges"
        right={
          <TouchableOpacity onPress={newChallenge} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#719AD1] items-center justify-center">
            <Ionicons name="add" size={24} color="#0B1422" />
          </TouchableOpacity>
        }
      />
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
        <PendingClaims onChanged={load} />

        {!data && !error ? <ActivityIndicator color="#8CB5EC" className="mt-10" /> : null}
        {error ? <Text className="text-[#F2A0A0] text-center mt-6">{error}</Text> : null}

        {data && data.invites.length > 0 ? (
          <View className="mb-6">
            <SectionTitle text="INVITES" count={data.invites.length} />
            {data.invites.map((item) => (
              <ChallengeCard
                key={item.id}
                item={item}
                onPress={() => open(item.id)}
                right={
                  <View className="flex-row ml-2">
                    <SmallButton label="No" tone="ghost" onPress={() => answer(item.id, false)} />
                    <SmallButton label="Join" onPress={() => answer(item.id, true)} />
                  </View>
                }
              />
            ))}
          </View>
        ) : null}

        {data ? (
          <View className="mb-6">
            <SectionTitle text="ACTIVE" count={data.active.length} />
            {data.active.length === 0 ? (
              <LinearGradient colors={['#1B2D4D', '#142238']} style={{ borderRadius: 28, padding: 22, borderWidth: 1, borderColor: '#263B55' }}>
                <Text className="text-[#F1F5FB] font-extrabold text-xl">Start your first challenge</Text>
                <Text className="text-[#91A5C0] mt-2">Streaks, lift races, team goals and more. Pick one and invite your friends.</Text>
                <View className="flex-row flex-wrap mt-4">
                  {KIND_ORDER.map((kind) => (
                    <View key={kind} style={{ backgroundColor: KINDS[kind].colors[0] }} className="flex-row items-center rounded-full px-3 py-1.5 mr-2 mb-2">
                      <Ionicons name={KINDS[kind].icon} size={13} color="#FFFFFF" />
                      <Text className="text-white text-xs font-semibold ml-1.5">{KINDS[kind].title}</Text>
                    </View>
                  ))}
                </View>
                <TouchableOpacity onPress={newChallenge} className="mt-2 self-start bg-[#719AD1] px-5 py-3 rounded-full">
                  <Text className="text-[#0B1422] font-bold">Start a challenge</Text>
                </TouchableOpacity>
              </LinearGradient>
            ) : (
              data.active.map((item) => <ChallengeCard key={item.id} item={item} onPress={() => open(item.id)} />)
            )}
          </View>
        ) : null}

        {data && data.past.length > 0 ? (
          <View>
            <SectionTitle text="FINISHED" />
            {data.past.map((item) => (
              <ChallengeCard key={item.id} item={item} onPress={() => open(item.id)} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}