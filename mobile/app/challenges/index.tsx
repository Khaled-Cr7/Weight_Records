import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { SmallButton } from '@/components/UserRow';
import { ChallengeService } from '@/services/challengeService';
import type { ChallengeList, ChallengeListItem } from '@/services/types/challenge';
import { metricTitle, ordinal, timeLeft } from '@/lib/challengeFormat';
import { ApiError } from '@/lib/api';

function Card({ item, onPress, right }: { item: ChallengeListItem; onPress: () => void; right?: React.ReactNode }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      className="bg-[#142238] border border-[#263B55] rounded-2xl p-4 mb-2"
    >
      <View className="flex-row items-center">
        <View className="flex-1">
          <Text className="text-[#F1F5FB] font-bold text-base" numberOfLines={1}>
            {item.name}
          </Text>
          <Text className="text-[#91A5C0] text-xs mt-1" numberOfLines={1}>
            {metricTitle(item.metric)} · {item.memberCount} {item.memberCount === 1 ? 'person' : 'people'} · {timeLeft(item.endAt)}
          </Text>
        </View>
        {right}
      </View>
    </TouchableOpacity>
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
      Alert.alert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    }
  };

  const open = (id: string) => router.push({ pathname: '/challenges/[id]', params: { id } } as any);
  const rank = (item: ChallengeListItem) =>
    item.myRank ? (
      <View className="items-end ml-3">
        <Text className="text-[#8CB5EC] text-lg font-bold">{ordinal(item.myRank)}</Text>
        <Text className="text-[#7186A1] text-[10px]">YOUR RANK</Text>
      </View>
    ) : null;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader
        title="Challenges"
        right={
          <TouchableOpacity
            onPress={() => router.push('/challenges/new' as any)}
            activeOpacity={0.8}
            className="w-10 h-10 rounded-full bg-[#719AD1] items-center justify-center"
          >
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
        {!data && !error ? <ActivityIndicator color="#8CB5EC" className="mt-10" /> : null}
        {error ? <Text className="text-[#F2A0A0] text-center mt-6">{error}</Text> : null}

        {data && data.invites.length > 0 ? (
          <View className="mb-6">
            <Text className="text-[#91A5C0] text-xs font-semibold mb-3">INVITES ({data.invites.length})</Text>
            {data.invites.map((item) => (
              <Card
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
            <Text className="text-[#91A5C0] text-xs font-semibold mb-3">ACTIVE ({data.active.length})</Text>
            {data.active.length === 0 ? (
              <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-6">
                <Text className="text-[#F1F5FB] font-bold text-lg">No active challenges</Text>
                <Text className="text-[#91A5C0] mt-2">Challenge your friends: most workouts, most weight lifted and more.</Text>
                <TouchableOpacity
                  onPress={() => router.push('/challenges/new' as any)}
                  className="mt-4 self-start bg-[#719AD1] px-5 py-3 rounded-full"
                >
                  <Text className="text-[#0B1422] font-bold">Start a challenge</Text>
                </TouchableOpacity>
              </View>
            ) : (
              data.active.map((item) => <Card key={item.id} item={item} onPress={() => open(item.id)} right={rank(item)} />)
            )}
          </View>
        ) : null}

        {data && data.past.length > 0 ? (
          <View>
            <Text className="text-[#91A5C0] text-xs font-semibold mb-3">FINISHED</Text>
            {data.past.map((item) => (
              <Card
                key={item.id}
                item={item}
                onPress={() => open(item.id)}
                right={
                  item.myRank ? (
                    <View className="flex-row items-center ml-3">
                      {item.myRank === 1 ? <Ionicons name="trophy" size={18} color="#E6C65C" /> : null}
                      <Text className="text-[#8CB5EC] text-lg font-bold ml-1">{ordinal(item.myRank)}</Text>
                    </View>
                  ) : null
                }
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}