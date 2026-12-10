import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { PendingClaims } from '@/components/challenge/PendingClaims';
import { Chip, GRADIENTS, HeroCard, IconBubble, SectionTitle, accentAt } from '@/components/ui/Design';
import { formatDate, formatDuration, formatKg, setText } from '@/lib/workoutFormat';
import { SET_STYLE } from '@/lib/setStyle';
import { WorkoutService } from '@/services/workoutService';
import type { Workout } from '@/services/types/workout';

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View className="mr-8">
      <Text className="text-white text-2xl font-extrabold" numberOfLines={1}>
        {value}
      </Text>
      <Text className="text-white/70 text-[10px] font-bold tracking-widest mt-0.5">{label}</Text>
    </View>
  );
}

export default function WorkoutSummaryScreen() {
  const { id, done } = useLocalSearchParams<{ id: string; done?: string }>();
  const router = useRouter();
  const justFinished = done === '1';
  const insets = useSafeAreaInsets();

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    WorkoutService.getById(id)
      .then((data) => {
        setWorkout(data);
        setStatus('ready');
      })
      .catch(() => setStatus((current) => (current === 'ready' ? current : 'error')));
  }, [id]);

  // Reloads every time the screen is shown again (for example after editing the workout)
  useFocusEffect(load);

  const leave = () => {
    if (justFinished) router.replace('/(tabs)/training' as any);
    else router.back();
  };

  const confirmDelete = () => {
    if (!workout) return;
    Alert.alert('Delete this workout?', 'It will be removed from your history. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await WorkoutService.remove(workout.id);
            leave();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Couldn't delete the workout");
          }
        },
      },
    ]);
  };

  if (status === 'loading') {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422] items-center justify-center">
        <ActivityIndicator color="#8CB5EC" />
      </SafeAreaView>
    );
  }

  if (status === 'error' || !workout) {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-[#91A5C0] text-center">Couldn't load this workout.</Text>
          <TouchableOpacity onPress={load} className="bg-[#719AD1] h-11 px-6 rounded-xl items-center justify-center mt-4">
            <Text className="text-[#0B1422] font-bold">Try again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const sets = workout.exercises.flatMap((exercise) => exercise.sets).filter((set) => set.isCompleted);
  const totalReps = sets.reduce((sum, set) => sum + (set.reps ?? 0), 0);
  const volume = sets.reduce((sum, set) => sum + (set.weightKg ?? 0) * (set.reps ?? 0), 0);

  const editWorkout = () => router.push({ pathname: '/workout/edit', params: { id: workout.id } } as any);

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      {justFinished ? (
        <View className="h-3" />
      ) : (
        <ScreenHeader
          right={
            <View className="flex-row items-center gap-2">
              <TouchableOpacity onPress={editWorkout} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center">
                <Ionicons name="create-outline" size={19} color="#8CB5EC" />
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmDelete} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center">
                <Ionicons name="trash-outline" size={18} color="#F2A0A0" />
              </TouchableOpacity>
            </View>
          }
        />
      )}

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 80 }}
        showsVerticalScrollIndicator={false}
      >
        {justFinished && <PendingClaims />}

        {/* Hero */}
        <HeroCard colors={justFinished ? GRADIENTS.mint : GRADIENTS.hero} icon={justFinished ? 'trophy' : 'checkmark-done'} iconSize={160}>
          <View className="flex-row items-center">
            {justFinished ? <Ionicons name="checkmark-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} /> : null}
            <Text className="text-white/80 text-xs font-bold tracking-widest">{justFinished ? 'WORKOUT COMPLETE' : 'WORKOUT'}</Text>
          </View>
          <Text className="text-white text-3xl font-extrabold mt-2" numberOfLines={2}>
            {workout.name}
          </Text>
          <Text className="text-white/80 text-sm mt-1">{formatDate(workout.finishedAt ?? workout.startedAt)}</Text>

          <View className="flex-row mt-5">
            <HeroStat value={formatDuration(workout.durationSeconds)} label="TIME" />
            <HeroStat value={formatKg(volume)} label="VOLUME" />
          </View>
          <View className="flex-row flex-wrap mt-4">
            <Chip icon="barbell-outline" text={`${workout.exercises.length} ${workout.exercises.length === 1 ? 'exercise' : 'exercises'}`} />
            <Chip icon="layers-outline" text={`${sets.length} sets`} />
            <Chip icon="repeat" text={`${totalReps} reps`} />
          </View>
        </HeroCard>

        {workout.notes ? (
          <View className="bg-[#142238] border border-[#263B55] rounded-2xl p-4 mt-4 flex-row">
            <IconBubble icon="create-outline" size={34} />
            <View className="flex-1 ml-3">
              <Text className="text-[#8CB5EC] text-[10px] font-bold tracking-widest">YOUR NOTE</Text>
              <Text className="text-[#DCE6F4] text-sm leading-5 mt-1">{workout.notes}</Text>
            </View>
          </View>
        ) : null}

        {workout.routineUpdatedAt && (
          <View className="flex-row items-center bg-[#1D3558] border border-[#2F5185] rounded-2xl p-3 mt-4">
            <Ionicons name="refresh-circle-outline" size={20} color="#8CB5EC" />
            <Text className="text-[#DCE6F4] text-sm ml-2 flex-1">Your routine was updated with these weights.</Text>
          </View>
        )}

        <SectionTitle title="Exercises" />

        {workout.exercises.map((exercise, exerciseIndex) => {
          const done = exercise.sets.filter((set) => set.isCompleted);
          // The best working set: heaviest, then most reps
          const best = done
            .filter((set) => set.setType !== 'WARMUP')
            .reduce<(typeof done)[number] | null>((top, set) => {
              if (!top) return set;
              const w = set.weightKg ?? 0;
              const tw = top.weightKg ?? 0;
              return w > tw || (w === tw && (set.reps ?? 0) > (top.reps ?? 0)) ? set : top;
            }, null);
          const accent = accentAt(exerciseIndex);
          return (
            <View key={exercise.id} className="bg-[#142238] border border-[#263B55] rounded-3xl p-4 mb-3 overflow-hidden">
              <Text style={{ position: 'absolute', right: 14, top: -4, fontSize: 56, lineHeight: 64, fontWeight: '800', color: `${accent}1F` }}>
                {String(exerciseIndex + 1).padStart(2, '0')}
              </Text>
              <View className="flex-row items-center pr-12">
                {exercise.exercise.image ? (
                  <Image source={{ uri: exercise.exercise.image }} className="w-12 h-12 rounded-xl bg-[#263B55]" resizeMode="cover" />
                ) : (
                  <View className="w-12 h-12 rounded-xl bg-[#263B55] items-center justify-center">
                    <Ionicons name="barbell-outline" size={20} color="#8CB5EC" />
                  </View>
                )}
                <View className="flex-1 ml-3">
                  <Text className="text-[#F1F5FB] font-bold" numberOfLines={2}>
                    {exercise.exercise.name}
                  </Text>
                  <Text className="text-[#91A5C0] text-xs mt-0.5">{done.length} {done.length === 1 ? 'set' : 'sets'}</Text>
                </View>
              </View>

              {exercise.notes ? (
                <View className="flex-row items-start bg-[#1A2740] border border-[#344C66] rounded-xl px-3 py-2 mt-3">
                  <Ionicons name="bulb-outline" size={14} color="#8CB5EC" style={{ marginTop: 2 }} />
                  <Text className="flex-1 text-[#C9D8EE] text-xs leading-4 ml-2">
                    <Text className="text-[#8CB5EC] font-bold">{'Your note: '}</Text>
                    {exercise.notes}
                  </Text>
                </View>
              ) : null}

              <View className="mt-3">
                {done.map((set, index) => {
                  const style = SET_STYLE[set.setType];
                  const number = done.slice(0, index + 1).filter((item) => item.setType === 'NORMAL').length;
                  const isBest = best?.id === set.id && done.length > 1;
                  return (
                    <View
                      key={set.id}
                      className={`flex-row items-center rounded-xl px-2 py-1.5 ${isBest ? 'bg-[#1D3558]' : ''}`}
                    >
                      <View style={{ width: 30, backgroundColor: style.bg, borderColor: style.border, borderWidth: 1 }} className="h-7 rounded-lg items-center justify-center">
                        <Text style={{ color: style.text }} className="text-xs font-bold">
                          {set.setType === 'NORMAL' ? number : set.setType === 'WARMUP' ? 'W' : 'D'}
                        </Text>
                      </View>
                      <Text className="text-[#DCE6F4] text-sm ml-3 flex-1">{setText(set.weightKg, set.reps)}</Text>
                      {isBest ? (
                        <View className="flex-row items-center">
                          <Ionicons name="star" size={12} color="#E8B86B" />
                          <Text className="text-[#E8B86B] text-[10px] font-bold tracking-widest ml-1">BEST</Text>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}

        {error && <Text className="text-[#F2A0A0] text-sm text-center mt-4">{error}</Text>}

        {justFinished ? (
          <>
            <TouchableOpacity onPress={leave} activeOpacity={0.85} className="bg-[#719AD1] h-12 rounded-xl items-center justify-center mt-4">
              <Text className="text-[#0B1422] font-bold">Done</Text>
            </TouchableOpacity>
            <View className="flex-row gap-3 mt-3">
              <TouchableOpacity onPress={editWorkout} activeOpacity={0.85} className="flex-1 h-12 rounded-xl border border-[#263B55] bg-[#142238] flex-row items-center justify-center gap-2">
                <Ionicons name="create-outline" size={18} color="#8CB5EC" />
                <Text className="text-[#DCE6F4] font-semibold" numberOfLines={1}>
                  Edit
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmDelete} activeOpacity={0.85} className="flex-1 h-12 rounded-xl border border-[#4A2A33] flex-row items-center justify-center gap-2">
                <Ionicons name="trash-outline" size={18} color="#F2A0A0" />
                <Text className="text-[#F2A0A0] font-semibold" numberOfLines={1}>
                  Delete
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}