import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Podium } from '@/components/challenge/Podium';
import { BoardRow } from '@/components/challenge/BoardRow';
import { LeaderboardService } from '@/services/leaderboardService';
import type { BoardMetric, BoardPeriod, FeaturedExercise, FriendsBoard } from '@/services/types/leaderboard';
import { CATEGORIES, LIFT_METRICS, PERIODS } from '@/lib/leaderboardFormat';
import { MUSCLES, ordinal } from '@/lib/challengeFormat';
import { useExercisePicker } from '@/store/exercisePicker';
import { useAuth } from '@/store/auth';
import { ApiError } from '@/lib/api';

function Chip({ label, active, accent, onPress, icon }: { label: string; active: boolean; accent: string; onPress: () => void; icon?: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <TouchableOpacity
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      activeOpacity={0.8}
      style={active ? { backgroundColor: accent, borderColor: accent } : undefined}
      className={`flex-row items-center px-3.5 h-10 rounded-full border mr-2 ${active ? '' : 'bg-[#142238] border-[#263B55]'}`}
    >
      {icon ? <Ionicons name={icon} size={15} color={active ? '#0B1422' : accent} style={{ marginRight: 6 }} /> : null}
      <Text style={{ color: active ? '#0B1422' : '#DCE6F4' }} className="font-bold text-sm">
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export default function FriendsLeaderboard() {
  const router = useRouter();
  const meId = useAuth((s) => s.user?.id);
  const [catKey, setCatKey] = useState('volume');
  const [liftMetric, setLiftMetric] = useState<BoardMetric>('HEAVIEST');
  const [period, setPeriod] = useState<BoardPeriod>('MONTH');
  const [focus, setFocus] = useState<'ALL' | 'EXERCISE' | 'MUSCLE'>('ALL');
  const [exercise, setExercise] = useState<{ id: string; name: string } | null>(null); // for Lifts
  const [focusExercise, setFocusExercise] = useState<{ id: string; name: string } | null>(null); // for "One exercise"
  const pickTarget = React.useRef<'lift' | 'focus'>('lift');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [featured, setFeatured] = useState<FeaturedExercise[]>([]);
  const [board, setBoard] = useState<FriendsBoard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const cat = CATEGORIES.find((c) => c.key === catKey) ?? CATEGORIES[0];
  const isLifts = cat.metric === null;
  const metric: BoardMetric = isLifts ? liftMetric : (cat.metric as BoardMetric);
  const exerciseId = isLifts ? exercise?.id : cat.focus && focus === 'EXERCISE' ? focusExercise?.id : undefined;
  const muscleName = cat.focus && focus === 'MUSCLE' ? muscle ?? undefined : undefined;
  // Waiting for an exercise / muscle to be chosen
  const needsChoice = (isLifts && !exercise) || (cat.focus && focus === 'EXERCISE' && !focusExercise) || (cat.focus && focus === 'MUSCLE' && !muscle);

  useEffect(() => {
    LeaderboardService.featured().then(setFeatured).catch(() => {});
  }, []);

  // Back from the exercise library
  useFocusEffect(
    useCallback(() => {
      const chosen = useExercisePicker.getState().take();
      if (chosen.length > 0) {
        const item = { id: chosen[0].id, name: chosen[0].name };
        if (pickTarget.current === 'focus') setFocusExercise(item);
        else setExercise(item);
      }
    }, [])
  );

  const load = useCallback(async () => {
    if (needsChoice) {
      setBoard(null);
      setLoading(false);
      return;
    }
    try {
      setBoard(await LeaderboardService.get({ metric, period, exerciseId, muscle: muscleName }));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the leaderboard');
    } finally {
      setLoading(false);
    }
  }, [needsChoice, metric, period, exerciseId, muscleName]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const pickOther = (target: 'lift' | 'focus' = 'lift') => {
    pickTarget.current = target;
    router.push({ pathname: '/exercises', params: { pick: '1' } } as any);
  };
  const periodText = !cat.period ? 'current' : PERIODS.find((p) => p.key === period)?.text ?? '';
  const scope = isLifts ? exercise?.name ?? '' : focus === 'EXERCISE' ? focusExercise?.name ?? '' : focus === 'MUSCLE' ? muscle ?? '' : 'everything';
  const rows = board?.rows ?? [];
  const hasData = rows.some((r) => r.value > 0);
  const me = board?.me ?? null;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Friends leaderboard" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 }}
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
        <View className="px-5">
          <LinearGradient colors={cat.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, padding: 20, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: -12, bottom: -22, opacity: 0.2 }}>
              <Ionicons name={cat.icon} size={140} color="#FFFFFF" />
            </View>
            <Text className="text-white/80 text-xs font-bold tracking-widest">{cat.title.toUpperCase()}</Text>
            <Text className="text-white text-2xl font-extrabold mt-1 pr-16" numberOfLines={2}>
              {me && hasData ? `You are ${ordinal(me.rank)} of ${board?.total}` : cat.hint}
            </Text>
            <Text className="text-white/85 mt-1" numberOfLines={1}>
              {isLifts && !exercise ? 'Choose an exercise below' : `${scope} · ${periodText}`}
            </Text>
          </LinearGradient>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 16 }}>
          {CATEGORIES.map((c) => (
            <Chip key={c.key} label={c.title} icon={c.icon} accent={c.accent} active={c.key === catKey} onPress={() => setCatKey(c.key)} />
          ))}
        </ScrollView>

        <View className="px-5">
          {cat.period ? (
            <View className="flex-row bg-[#142238] border border-[#263B55] rounded-2xl p-1 mb-4">
              {PERIODS.map((p) => (
                <TouchableOpacity
                  key={p.key}
                  onPress={() => setPeriod(p.key)}
                  activeOpacity={0.8}
                  style={period === p.key ? { backgroundColor: cat.accent } : undefined}
                  className="flex-1 h-9 rounded-xl items-center justify-center"
                >
                  <Text style={{ color: period === p.key ? '#0B1422' : '#91A5C0' }} className="font-bold text-xs">
                    {p.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {isLifts ? (
            <>
              <View className="flex-row bg-[#142238] border border-[#263B55] rounded-2xl p-1 mb-3">
                {LIFT_METRICS.map((m) => (
                  <TouchableOpacity
                    key={m.key}
                    onPress={() => setLiftMetric(m.key)}
                    activeOpacity={0.8}
                    style={liftMetric === m.key ? { backgroundColor: '#263B55' } : undefined}
                    className="flex-1 h-9 rounded-xl items-center justify-center"
                  >
                    <Text style={{ color: liftMetric === m.key ? '#F1F5FB' : '#91A5C0' }} className="font-bold text-xs">
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
                {featured.map((f) => (
                  <Chip key={f.id} label={f.label} accent={cat.accent} active={exercise?.id === f.id} onPress={() => setExercise({ id: f.id, name: f.label })} />
                ))}
                <Chip label={exercise && !featured.some((f) => f.id === exercise.id) ? exercise.name : 'Other...'} icon="search" accent={cat.accent} active={!!exercise && !featured.some((f) => f.id === exercise.id)} onPress={() => pickOther('lift')} />
              </ScrollView>
            </>
          ) : null}

          {cat.focus ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3">
                <Chip label="Everything" accent={cat.accent} active={focus === 'ALL'} onPress={() => setFocus('ALL')} />
                <Chip label={focusExercise && focus === 'EXERCISE' ? focusExercise.name : 'One exercise'} icon="barbell" accent={cat.accent} active={focus === 'EXERCISE'} onPress={() => { setFocus('EXERCISE'); pickOther('focus'); }} />
                <Chip label="One muscle" icon="body" accent={cat.accent} active={focus === 'MUSCLE'} onPress={() => setFocus('MUSCLE')} />
              </ScrollView>
              {focus === 'EXERCISE' && focusExercise ? (
                <TouchableOpacity onPress={() => pickOther('focus')} className="mb-3">
                  <Text style={{ color: cat.accent }} className="text-xs font-bold">Change exercise</Text>
                </TouchableOpacity>
              ) : null}
              {focus === 'MUSCLE' ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
                  {MUSCLES.map((m) => (
                    <Chip key={m} label={m} accent={cat.accent} active={muscle === m} onPress={() => setMuscle(m)} />
                  ))}
                </ScrollView>
              ) : null}
            </>
          ) : null}

          {error ? <Text className="text-[#F2A0A0] mb-3">{error}</Text> : null}

          {needsChoice ? (
            <View className="items-center py-10">
              <Ionicons name="hand-left-outline" size={40} color="#344C66" />
              <Text className="text-[#91A5C0] mt-3 text-center">{isLifts || focus === 'EXERCISE' ? 'Pick an exercise to see who leads.' : 'Pick a muscle to see who leads.'}</Text>
            </View>
          ) : loading && !board ? (
            <ActivityIndicator color="#8CB5EC" style={{ marginTop: 40 }} />
          ) : board && !hasData ? (
            <View className="items-center py-10">
              <Ionicons name="trophy-outline" size={40} color="#344C66" />
              <Text className="text-[#91A5C0] mt-3 text-center">Nobody has logged this yet. Be the first!</Text>
            </View>
          ) : board ? (
            <>
              <Podium rows={rows} meId={meId} />
              {rows.slice(3).map((r) => (
                <BoardRow key={r.user.id} row={r} isMe={r.user.id === meId} accent={cat.accent} />
              ))}
              {rows.length < 2 ? <Text className="text-[#7186A1] text-center text-xs mt-4">Add friends to compete with them here.</Text> : null}
            </>
          ) : null}
        </View>
      </ScrollView>

      {me && hasData && me.rank > 3 ? (
        <View style={{ position: 'absolute', left: 20, right: 20, bottom: 24 }}>
          <BoardRow row={me} isMe accent={cat.accent} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}