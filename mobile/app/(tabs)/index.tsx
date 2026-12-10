import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { Avatar } from '@/components/Avatar';
import { ActiveWorkoutBanner } from '@/components/ActiveWorkoutBanner';
import { ProgramCard } from '@/components/ProgramCard';
import { Ring } from '@/components/charts/Ring';
import { startWorkout } from '@/lib/startWorkout';
import { formatDuration, formatKg } from '@/lib/workoutFormat';
import { MACRO_COLORS, fmtG, fmtKcal, localDay } from '@/lib/nutritionFormat';
import { useWeightUnit } from '@/lib/units';
import { ProgramService } from '@/services/programService';
import { NutritionService } from '@/services/nutritionService';
import { StatsService, type HomeStats } from '@/services/statsService';
import type { ProgramSummary } from '@/services/types/program';
import type { DayData } from '@/services/types/nutrition';
import { useAuth } from '@/store/auth';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Up late';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View className="flex-row justify-between items-center mt-8 mb-3">
      <Text className="text-[#F1F5FB] text-xl font-bold">{title}</Text>
      {action ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text className="text-[#8CB5EC] text-sm font-semibold">{action}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function StatCard({ value, label, icon, onPress }: { value: string; label: string; icon: IconName; onPress?: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={!onPress} activeOpacity={0.8} className="flex-1 rounded-2xl bg-[#142238] border border-[#263B55] p-3">
      <Ionicons name={icon} size={19} color="#8CB5EC" />
      <Text className="text-[#F1F5FB] text-2xl font-bold mt-3">{value}</Text>
      <Text className="text-[#91A5C0] text-xs mt-1">{label}</Text>
    </TouchableOpacity>
  );
}

function MacroPill({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  return (
    <View className="flex-1">
      <Text className="text-[#91A5C0] text-xs">{label}</Text>
      <Text className="text-[#F1F5FB] font-bold mt-0.5">
        {fmtG(value)}
        <Text className="text-[#7186A1] font-normal text-xs"> / {goal} g</Text>
      </Text>
      <View className="h-1.5 bg-[#0B1422] rounded-full mt-1.5 overflow-hidden">
        <View style={{ width: `${Math.min(100, goal > 0 ? (value / goal) * 100 : 0)}%`, backgroundColor: color }} className="h-full rounded-full" />
      </View>
    </View>
  );
}

export default function Home() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  useWeightUnit(); // redraw when the unit changes

  const [stats, setStats] = useState<HomeStats | null>(null);
  const [day, setDay] = useState<DayData | null>(null);
  const [mine, setMine] = useState<ProgramSummary[]>([]);
  const [readyMade, setReadyMade] = useState<ProgramSummary[]>([]);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    const [s, d, p] = await Promise.allSettled([StatsService.home(), NutritionService.day(localDay()), ProgramService.list()]);
    if (s.status === 'fulfilled') setStats(s.value);
    if (d.status === 'fulfilled') setDay(d.value);
    if (p.status === 'fulfilled') {
      setMine(p.value.mine);
      setReadyMade(p.value.readyMade);
    }
    setFailed(s.status === 'rejected');
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const start = async (routineId?: string) => {
    setStarting(true);
    await startWorkout(router, routineId);
    setStarting(false);
  };

  const openProgram = (id: string) => router.push({ pathname: '/programs/[id]', params: { id } } as any);

  const week = stats?.week;
  const next = stats?.next ?? null;
  const name = user?.displayName || user?.username || '';

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-5 pt-4 pb-32"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#8CB5EC" colors={['#719AD1']} />}
      >
        {/* Header */}
        <View className="flex-row justify-between items-center mb-6">
          <View className="flex-row items-center gap-3">
            <Image source={require('../../assets/images/repsy-symbol-transparent.png')} className="w-11 h-11" resizeMode="contain" />
            <Text className="text-[#F1F5FB] text-2xl font-bold">Repsy</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/my-profile')} activeOpacity={0.8}>
            {user ? <Avatar user={user} size={44} /> : null}
          </TouchableOpacity>
        </View>

        <Text className="text-[#91A5C0] text-sm">{greeting().toUpperCase()}</Text>
        <Text className="text-[#F1F5FB] text-[29px] font-bold mt-1 mb-5" numberOfLines={1}>
          {name ? `Hi, ${name}` : 'Ready to train?'}
        </Text>

        <ActiveWorkoutBanner />

        {failed && !stats ? (
          <TouchableOpacity onPress={refresh} className="bg-[#142238] border border-[#263B55] rounded-2xl p-4 mb-4 flex-row items-center">
            <Ionicons name="cloud-offline-outline" size={20} color="#F2A0A0" />
            <Text className="text-[#DCE6F4] ml-3 flex-1">Couldn't load your dashboard. Tap to try again.</Text>
          </TouchableOpacity>
        ) : null}

        {/* Up next */}
        {!stats ? (
          <View className="h-48 rounded-3xl bg-[#142238] border border-[#263B55] items-center justify-center">
            {failed ? null : <ActivityIndicator color="#8CB5EC" />}
          </View>
        ) : next ? (
          <LinearGradient colors={['#1F3A60', '#162A45']} style={{ borderRadius: 24, padding: 20, borderWidth: 1, borderColor: '#344C66' }}>
            <View className="flex-row justify-between items-center">
              <Text className="text-[#8CB5EC] text-xs font-bold tracking-widest">UP NEXT</Text>
              <Text className="text-[#91A5C0] text-xs" numberOfLines={1}>{next.reason}</Text>
            </View>
            <TouchableOpacity onPress={() => router.push({ pathname: '/routines/[id]', params: { id: next.routineId } } as any)} activeOpacity={0.8}>
              <Text className="text-[#F1F5FB] text-3xl font-bold mt-4" numberOfLines={2}>{next.name}</Text>
              {next.muscles.length > 0 ? (
                <Text className="text-[#91A5C0] text-sm mt-1.5 capitalize">{next.muscles.join(' · ')}</Text>
              ) : null}
            </TouchableOpacity>
            <View className="flex-row items-center gap-4 mt-4 mb-5">
              {next.minutes > 0 ? (
                <View className="flex-row items-center gap-1">
                  <Ionicons name="time-outline" size={16} color="#91A5C0" />
                  <Text className="text-[#91A5C0] text-xs">~{next.minutes} min</Text>
                </View>
              ) : null}
              <View className="flex-row items-center gap-1">
                <Ionicons name="fitness-outline" size={16} color="#91A5C0" />
                <Text className="text-[#91A5C0] text-xs">
                  {next.exerciseCount} {next.exerciseCount === 1 ? 'exercise' : 'exercises'} · {next.setCount} sets
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => start(next.routineId)}
              disabled={starting}
              activeOpacity={0.85}
              className="bg-[#719AD1] h-12 rounded-xl flex-row items-center justify-center gap-2"
            >
              {starting ? <ActivityIndicator color="#0B1422" /> : <Ionicons name="play" size={17} color="#0B1422" />}
              <Text className="text-[#0B1422] font-bold">Start workout</Text>
            </TouchableOpacity>
          </LinearGradient>
        ) : (
          <View className="rounded-3xl bg-[#192C46] border border-[#344C66] p-5">
            <Text className="text-[#8CB5EC] text-xs font-bold tracking-widest">GET STARTED</Text>
            <Text className="text-[#F1F5FB] text-2xl font-bold mt-3">Pick a program or build a routine</Text>
            <Text className="text-[#91A5C0] text-sm mt-2 mb-5">Copy a ready-made program below, make your own in Train, or just start an empty workout.</Text>
            <View className="flex-row gap-3">
              <TouchableOpacity onPress={() => router.push('/(tabs)/training')} activeOpacity={0.85} className="flex-1 bg-[#719AD1] h-12 rounded-xl items-center justify-center">
                <Text className="text-[#0B1422] font-bold">Go to Train</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => start()} disabled={starting} activeOpacity={0.85} className="flex-1 border border-[#719AD1] h-12 rounded-xl items-center justify-center">
                <Text className="text-[#8CB5EC] font-bold">Empty workout</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* This week */}
        <SectionTitle title="This week" action="Progress" onAction={() => router.push('/(tabs)/progress')} />
        <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-5">
          <View className="flex-row items-center">
            <Ring progress={week ? week.count / week.goal : 0} size={72} stroke={8} color={week && week.count >= week.goal ? '#5BD6A0' : '#719AD1'}>
              <Text className="text-[#F1F5FB] font-bold text-lg">{week ? `${week.count}/${week.goal}` : '-'}</Text>
            </Ring>
            <View className="ml-4 flex-1">
              <Text className="text-[#F1F5FB] font-bold text-base">
                {!week ? ' ' : week.count >= week.goal ? 'Weekly goal reached!' : `${week.goal - week.count} more to reach your goal`}
              </Text>
              <TouchableOpacity onPress={() => router.push('/settings' as any)} hitSlop={6}>
                <Text className="text-[#8CB5EC] text-xs mt-1">Goal: {week?.goal ?? '-'} workouts a week · change</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View className="flex-row justify-between mt-5">
            {DAY_LETTERS.map((letter, index) => {
              const trained = week?.days[index] ?? false;
              const today = week?.todayIndex === index;
              return (
                <View key={index} className="items-center gap-2">
                  <View
                    className={`w-9 h-9 rounded-full items-center justify-center ${trained ? 'bg-[#719AD1]' : 'bg-[#263B55]'}`}
                    style={today && !trained ? { borderWidth: 2, borderColor: '#719AD1' } : undefined}
                  >
                    <Ionicons name={trained ? 'checkmark' : 'remove'} size={17} color={trained ? '#0B1422' : '#7186A1'} />
                  </View>
                  <Text className={`text-xs ${today ? 'text-[#F1F5FB] font-bold' : 'text-[#91A5C0]'}`}>{letter}</Text>
                </View>
              );
            })}
          </View>
        </View>

        <View className="flex-row gap-3 mt-3">
          <StatCard value={stats ? String(stats.totalWorkouts) : '-'} label="Workouts" icon="barbell-outline" onPress={() => router.push('/workout/history' as any)} />
          <StatCard value={stats ? String(stats.weekStreak) : '-'} label={stats?.weekStreak === 1 ? 'Week streak' : 'Weeks streak'} icon="flame-outline" />
          <StatCard value={week ? `${week.count}/${week.goal}` : '-'} label="Weekly goal" icon="trophy-outline" onPress={() => router.push('/settings' as any)} />
        </View>

        {/* Last workout */}
        {stats?.lastWorkout ? (
          <>
            <SectionTitle title="Last workout" action="History" onAction={() => router.push('/workout/history' as any)} />
            <TouchableOpacity
              onPress={() => router.push({ pathname: '/workout/summary', params: { id: stats.lastWorkout!.id } } as any)}
              activeOpacity={0.8}
              className="bg-[#142238] border border-[#263B55] rounded-2xl p-4 flex-row items-center"
            >
              <View className="w-11 h-11 rounded-xl bg-[#192C46] items-center justify-center">
                <Ionicons name="checkmark-done" size={22} color="#5BD6A0" />
              </View>
              <View className="ml-3 flex-1">
                <Text className="text-[#F1F5FB] font-bold" numberOfLines={1}>{stats.lastWorkout.name}</Text>
                <Text className="text-[#91A5C0] text-xs mt-1">
                  {new Date(stats.lastWorkout.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
                  {` · ${formatDuration(stats.lastWorkout.durationSeconds)} · ${stats.lastWorkout.setCount} sets`}
                  {stats.lastWorkout.volumeKg > 0 ? ` · ${formatKg(stats.lastWorkout.volumeKg)}` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#7186A1" />
            </TouchableOpacity>
          </>
        ) : null}

        {/* Nutrition today */}
        <SectionTitle title="Nutrition today" action="Diary" onAction={() => router.push('/(tabs)/nutrition')} />
        <TouchableOpacity onPress={() => router.push('/(tabs)/nutrition')} activeOpacity={0.85} className="bg-[#142238] border border-[#263B55] rounded-3xl p-5">
          {day ? (
            <>
              <View className="flex-row items-end justify-between">
                <Text className="text-[#F1F5FB] text-2xl font-bold">
                  {fmtKcal(day.totals.kcal)}
                  <Text className="text-[#91A5C0] text-sm font-normal"> / {fmtKcal(day.goal.calories)} kcal</Text>
                </Text>
                <Text className={`text-xs font-semibold ${day.remaining.kcal < 0 ? 'text-[#F2A0A0]' : 'text-[#8CB5EC]'}`}>
                  {day.remaining.kcal < 0 ? `${fmtKcal(-day.remaining.kcal)} over` : `${fmtKcal(day.remaining.kcal)} left`}
                </Text>
              </View>
              <View className="h-2 bg-[#0B1422] rounded-full mt-3 overflow-hidden">
                <View
                  style={{
                    width: `${Math.min(100, (day.totals.kcal / Math.max(1, day.goal.calories)) * 100)}%`,
                    backgroundColor: day.remaining.kcal < 0 ? MACRO_COLORS.over : MACRO_COLORS.kcal,
                  }}
                  className="h-full rounded-full"
                />
              </View>
              <View className="flex-row gap-4 mt-4">
                <MacroPill label="Protein" value={day.totals.protein} goal={day.goal.protein} color={MACRO_COLORS.protein} />
                <MacroPill label="Carbs" value={day.totals.carbs} goal={day.goal.carbs} color={MACRO_COLORS.carbs} />
                <MacroPill label="Fat" value={day.totals.fat} goal={day.goal.fat} color={MACRO_COLORS.fat} />
              </View>
            </>
          ) : (
            <View className="h-24 items-center justify-center">
              <ActivityIndicator color="#8CB5EC" />
            </View>
          )}
        </TouchableOpacity>

        {/* Programs: the user's own first, otherwise the ready-made ones to get started */}
        <SectionTitle
          title={mine.length > 0 ? 'Your programs' : 'Ready-made programs'}
          action="See all"
          onAction={() => router.push((mine.length > 0 ? '/(tabs)/training' : '/programs') as any)}
        />
        <View className="flex-row flex-wrap justify-between">
          {(mine.length > 0 ? mine : readyMade).slice(0, 4).map((program) => (
            <ProgramCard key={program.id} program={program} onPress={() => openProgram(program.id)} />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
