import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { useAuth } from '@/store/auth';
import { ChallengeService } from '@/services/challengeService';
import type { ChallengeDetail } from '@/services/types/challenge';
import { formatScore, metricTitle, timeLeft } from '@/lib/challengeFormat';
import { ApiError } from '@/lib/api';

const MEDAL = ['#E6C65C', '#C0C8D4', '#C98A5C'];

export default function ChallengeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const meId = useAuth((s) => s.user?.id);
  const [challenge, setChallenge] = useState<ChallengeDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setChallenge(await ChallengeService.get(String(id)));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this challenge');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const run = async (task: () => Promise<unknown>, leaveScreen = false) => {
    setBusy(true);
    try {
      await task();
      if (leaveScreen) router.back();
      else await load();
    } catch (e) {
      Alert.alert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const confirm = (title: string, message: string, label: string, task: () => Promise<unknown>) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: label, style: 'destructive', onPress: () => run(task, true) },
    ]);

  if (!challenge) {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center px-8">
          {error ? <Text className="text-[#F2A0A0] text-center">{error}</Text> : <ActivityIndicator color="#8CB5EC" />}
        </View>
      </SafeAreaView>
    );
  }

  const joined = challenge.myStatus === 'JOINED';
  const winner = challenge.ended && challenge.leaderboard[0]?.rank === 1 ? challenge.leaderboard[0] : null;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader />
      <ScrollView
        contentContainerStyle={{ padding: 24, paddingBottom: 60 }}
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
        <Text className="text-[#91A5C0] text-xs font-bold tracking-widest">{metricTitle(challenge.metric).toUpperCase()}</Text>
        <Text className="text-[#F1F5FB] text-3xl font-bold mt-1">{challenge.name}</Text>
        <Text className="text-[#91A5C0] mt-2">
          {challenge.ended ? 'Finished' : timeLeft(challenge.endAt)} · ends {new Date(challenge.endAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
          {challenge.creator ? ` · by ${challenge.isCreator ? 'you' : challenge.creator.displayName || challenge.creator.username}` : ''}
        </Text>

        {winner ? (
          <View className="flex-row items-center bg-[#192C46] border border-[#344C66] rounded-2xl p-4 mt-5">
            <Ionicons name="trophy" size={26} color="#E6C65C" />
            <Text className="text-[#F1F5FB] font-bold text-base ml-3 flex-1">
              {winner.user.id === meId ? 'You won!' : `${winner.user.displayName || winner.user.username} won`}
            </Text>
          </View>
        ) : null}

        {!joined && !challenge.ended ? (
          <View className="bg-[#142238] border border-[#263B55] rounded-2xl p-4 mt-5">
            <Text className="text-[#F1F5FB] font-semibold">You're invited</Text>
            <Text className="text-[#91A5C0] text-xs mt-1">Workouts you finish while it runs count, even before you join.</Text>
            <View className="flex-row mt-3">
              <TouchableOpacity
                onPress={() => run(() => ChallengeService.join(challenge.id))}
                disabled={busy}
                className={`flex-1 h-12 rounded-2xl bg-[#719AD1] items-center justify-center mr-2 ${busy ? 'opacity-50' : ''}`}
              >
                <Text className="text-[#0B1422] font-bold">Join</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => run(() => ChallengeService.decline(challenge.id), true)}
                disabled={busy}
                className={`flex-1 h-12 rounded-2xl bg-[#192C46] border border-[#344C66] items-center justify-center ${busy ? 'opacity-50' : ''}`}
              >
                <Text className="text-[#DCE6F4] font-bold">Decline</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <Text className="text-[#91A5C0] text-xs font-semibold mt-8 mb-3">LEADERBOARD</Text>
        {challenge.leaderboard.map((row) => {
          const me = row.user.id === meId;
          return (
            <View
              key={row.user.id}
              className={`flex-row items-center rounded-2xl p-3 mb-2 border ${me ? 'bg-[#192C46] border-[#719AD1]' : 'bg-[#142238] border-[#263B55]'}`}
            >
              <View className="w-8 items-center">
                {row.rank <= 3 ? (
                  <Ionicons name="medal" size={22} color={MEDAL[row.rank - 1]} />
                ) : (
                  <Text className="text-[#91A5C0] font-bold text-base">{row.rank}</Text>
                )}
              </View>
              <Avatar user={row.user} size={40} />
              <Text className="text-[#F1F5FB] font-semibold text-base ml-3 flex-1" numberOfLines={1}>
                {me ? 'You' : row.user.displayName || row.user.username}
              </Text>
              <Text className="text-[#8CB5EC] font-bold">{formatScore(challenge.metric, row.value)}</Text>
            </View>
          );
        })}

        {challenge.waitingCount > 0 ? (
          <Text className="text-[#7186A1] text-xs mt-2">
            Waiting for {challenge.waitingCount} {challenge.waitingCount === 1 ? 'reply' : 'replies'}
            {challenge.waiting.length > 0 ? `: ${challenge.waiting.map((u) => u.displayName || u.username).join(', ')}` : ''}
          </Text>
        ) : null}

        {challenge.isCreator ? (
          <TouchableOpacity
            onPress={() => confirm('Delete this challenge?', 'It is removed for everyone.', 'Delete', () => ChallengeService.remove(challenge.id))}
            disabled={busy}
            className="h-12 rounded-2xl items-center justify-center mt-8"
          >
            <Text className="text-[#F2A0A0] font-semibold">Delete challenge</Text>
          </TouchableOpacity>
        ) : joined ? (
          <TouchableOpacity
            onPress={() => confirm('Leave this challenge?', 'You will disappear from the leaderboard.', 'Leave', () => ChallengeService.leave(challenge.id))}
            disabled={busy}
            className="h-12 rounded-2xl items-center justify-center mt-8"
          >
            <Text className="text-[#F2A0A0] font-semibold">Leave challenge</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}