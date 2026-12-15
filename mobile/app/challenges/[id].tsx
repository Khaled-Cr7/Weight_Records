import React, { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { BoardRow } from '@/components/challenge/BoardRow';
import { Hero } from '@/components/challenge/Hero';
import { PendingClaims } from '@/components/challenge/PendingClaims';
import { Podium } from '@/components/challenge/Podium';
import { StreakCalendar } from '@/components/challenge/StreakCalendar';
import { useAuth } from '@/store/auth';
import { ChallengeService } from '@/services/challengeService';
import type { ChallengeDetail } from '@/services/types/challenge';
import { KINDS, MEASURES, shortDate } from '@/lib/challengeFormat';
import { ApiError } from '@/lib/api';
import { formatWeight } from '@/lib/units';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
function Panel({ children }: { children: React.ReactNode }) {
  return <View className="bg-th-card border border-th-line rounded-3xl p-4 mb-5">{children}</View>;
}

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
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const confirm = (title: string, message: string, label: string, task: () => Promise<unknown>) =>
    showAlert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: label, style: 'destructive', onPress: () => run(task, true) },
    ]);

  if (!challenge) {
    return (
      <SafeAreaView className="flex-1 bg-th-bg">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center px-8">
          {error ? <Text className="text-th-red text-center">{error}</Text> : <ActivityIndicator color={C.accent} />}
        </View>
      </SafeAreaView>
    );
  }

  const look = KINDS[challenge.kind];
  const joined = challenge.myStatus === 'JOINED';
  const rows = challenge.leaderboard;
  const cfg = challenge.config;

  // Who won (when it is over)
  const winners = challenge.ended ? rows.filter((r) => r.badge === 'WINNER' || r.badge === 'MVP') : [];
  const teamDone = challenge.team && challenge.ended;
  let bannerTitle = '';
  let bannerSub = '';
  if (challenge.ended) {
    if (challenge.kind === 'TEAM_GOAL') {
      bannerTitle = challenge.team?.reached ? 'Goal reached!' : 'Goal missed';
      bannerSub = challenge.team?.reached ? 'You did it together.' : `${challenge.team?.label ?? ''}`;
    } else if (winners.length > 0) {
      const names = winners.map((w) => (w.user.id === meId ? 'You' : w.user.displayName || w.user.username));
      bannerTitle = names.length === 1 ? (names[0] === 'You' ? 'You won!' : `${names[0]} won`) : `${names.join(' and ')} won`;
      bannerSub = names.length === 1 ? winners[0].label : 'They share the win.';
    } else {
      bannerTitle = 'No winner';
      bannerSub = 'Nobody got on the board.';
    }
  }

  // The leaderboard: a podium for the top 3 when there is something to show, then everyone else
  const scored = rows.filter((r) => r.value > 0 || r.at !== null);
  const showPodium = challenge.kind !== 'STREAK' && scored.length >= 2;
  const listRows = showPodium ? rows.slice(Math.min(3, scored.length)) : rows;
  const podiumRows = showPodium ? rows.slice(0, Math.min(3, scored.length)) : [];

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={C.accent}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <Hero
          kind={challenge.kind}
          name={challenge.name}
          rule={challenge.rule}
          endAt={challenge.endAt}
          ended={challenge.ended}
          members={rows.length}
          creatorName={challenge.creator ? (challenge.isCreator ? 'by you' : `by ${challenge.creator.displayName || challenge.creator.username}`) : undefined}
        />

        {challenge.ended ? (
          <LinearGradient colors={[C.amberhi, C.amberbg]} style={{ borderRadius: 24, padding: 16, marginTop: 16, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#8F6F1C' }}>
            <Ionicons name={challenge.kind === 'TEAM_GOAL' && !challenge.team?.reached ? 'flag' : 'trophy'} size={34} color={C.gold} />
            <View className="ml-4 flex-1">
              <Text className="text-th-text text-xl font-extrabold">{bannerTitle}</Text>
              {bannerSub ? <Text className="text-th-warmtext text-sm mt-0.5">{bannerSub}</Text> : null}
            </View>
          </LinearGradient>
        ) : null}

        {!joined && !challenge.ended ? (
          <View className="bg-th-card border border-th-line rounded-3xl p-4 mt-4">
            <Text className="text-th-text font-bold text-base">You're invited</Text>
            <Text className="text-th-muted text-xs mt-1">{look.explain}</Text>
            <View className="flex-row mt-3">
              <TouchableOpacity
                onPress={() => run(() => ChallengeService.join(challenge.id))}
                disabled={busy}
                className={`flex-1 h-12 rounded-2xl bg-th-primary items-center justify-center mr-2 ${busy ? 'opacity-50' : ''}`}
              >
                <Text className="text-th-ink font-bold">Join</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => run(() => ChallengeService.decline(challenge.id), true)}
                disabled={busy}
                className={`flex-1 h-12 rounded-2xl bg-th-card2 border border-th-line2 items-center justify-center ${busy ? 'opacity-50' : ''}`}
              >
                <Text className="text-th-text2 font-bold">Decline</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <View className="mt-5">
          {joined && challenge.pendingClaim ? <PendingClaims challengeId={challenge.id} onChanged={load} /> : null}

          {/* What is being chased */}
          {challenge.kind === 'FIRST_TO_LIFT' && cfg.targetValue !== null ? (
            <Panel>
              <Text className="text-th-purple text-xs font-extrabold tracking-widest">THE LIFT</Text>
              <Text className="text-th-text text-4xl font-black mt-2">
                {cfg.targetValue > 0 ? `${formatWeight(cfg.targetValue)} x ${cfg.targetReps}` : `${cfg.targetReps} reps`}
              </Text>
              <Text className="text-th-text2 mt-1">{challenge.exercise?.name}{cfg.targetValue === 0 ? ' · bodyweight' : ''}</Text>
              <Text className="text-th-muted text-xs mt-3">
                {challenge.ended ? 'Someone confirmed it. The challenge is over.' : 'Finish a workout with this lift, then confirm it. The first confirmed lift wins.'}
              </Text>
            </Panel>
          ) : null}

          {challenge.kind === 'BEST_LIFT' ? (
            <Panel>
              <Text className="text-th-gold text-xs font-extrabold tracking-widest">WHAT COUNTS</Text>
              <Text className="text-th-text text-2xl font-black mt-2">{MEASURES.find((m) => m.key === cfg.liftMeasure)?.title}</Text>
              <Text className="text-th-text2 mt-1">{challenge.exercise?.name}</Text>
              <Text className="text-th-muted text-xs mt-3">
                {MEASURES.find((m) => m.key === cfg.liftMeasure)?.hint}. Ends {shortDate(challenge.endAt)}.
              </Text>
            </Panel>
          ) : null}

          {challenge.kind === 'TEAM_GOAL' && challenge.team ? (
            <Panel>
              <Text className="text-th-red text-xs font-extrabold tracking-widest">TEAM PROGRESS</Text>
              <Text className="text-th-text text-2xl font-black mt-2">{Math.round(challenge.team.progress * 100)}%</Text>
              <View className="h-4 rounded-full bg-th-bg mt-3 overflow-hidden">
                <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${Math.max(3, Math.round(challenge.team.progress * 100))}%`, height: '100%', borderRadius: 999 }} />
              </View>
              <Text className="text-th-muted text-xs mt-2">{challenge.team.label}</Text>
            </Panel>
          ) : null}

          {challenge.kind === 'STREAK' && challenge.streak ? (
            <StreakCalendar streak={challenge.streak} startAt={challenge.startAt} rows={rows} meId={meId} />
          ) : null}

          <Text className="text-th-muted text-xs font-bold tracking-widest mb-3">
            {challenge.kind === 'STREAK' ? 'STANDINGS' : challenge.kind === 'TEAM_GOAL' ? 'WHO DID WHAT' : 'LEADERBOARD'}
          </Text>

          {showPodium ? <Podium rows={podiumRows} meId={meId} /> : null}
          {listRows.map((row) => (
            <BoardRow key={row.user.id} row={row} isMe={row.user.id === meId} accent={look.accent} dim={row.badge === 'OUT'} />
          ))}
        </View>

        {challenge.waitingCount > 0 ? (
          <Text className="text-th-dim text-xs mt-1">
            Waiting for {challenge.waitingCount} {challenge.waitingCount === 1 ? 'reply' : 'replies'}
            {challenge.waiting.length > 0 ? `: ${challenge.waiting.map((u) => u.displayName || u.username).join(', ')}` : ''}
          </Text>
        ) : null}

        {!teamDone && !challenge.ended ? <Text className="text-th-faint2 text-xs mt-4">{look.explain}</Text> : null}

        {challenge.isCreator ? (
          <TouchableOpacity
            onPress={() => confirm('Delete this challenge?', 'It is removed for everyone.', 'Delete', () => ChallengeService.remove(challenge.id))}
            disabled={busy}
            className="h-12 rounded-2xl items-center justify-center mt-6"
          >
            <Text className="text-th-red font-semibold">Delete challenge</Text>
          </TouchableOpacity>
        ) : joined ? (
          <TouchableOpacity
            onPress={() => confirm('Leave this challenge?', 'You will disappear from the leaderboard.', 'Leave', () => ChallengeService.leave(challenge.id))}
            disabled={busy}
            className="h-12 rounded-2xl items-center justify-center mt-6"
          >
            <Text className="text-th-red font-semibold">Leave challenge</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}