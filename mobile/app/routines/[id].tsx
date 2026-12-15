import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ShareButton } from '@/components/ShareButton';
import { SetTags } from '@/components/SetTags';
import { startWorkout } from '@/lib/startWorkout';
import { countDrops, countSets, countWarmups, plural, repsText, topMuscles } from '@/lib/routineFormat';
import { formatClock } from '@/lib/workoutFormat';
import { Chip, HeroCard, SectionTitle, accentAt } from '@/components/ui/Design';
import { SET_STYLE } from '@/lib/setStyle';
import { RoutineService } from '@/services/programService';
import type { Routine } from '@/services/types/program';

import { showAlert } from '@/components/ui/Dialog';
import { ZoomableImage } from '@/components/ImageViewer';
import { CopyRoutineSheet } from '@/components/RoutineCopySheets';
function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View className="mr-6">
      <Text style={{ color }} className="text-3xl font-bold">
        {value}
      </Text>
      <Text className="text-white/70 text-[10px] font-bold tracking-widest mt-0.5">{label}</Text>
    </View>
  );
}

export default function RoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [routine, setRoutine] = useState<Routine | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [copying, setCopying] = useState(false);

  // Loads when the screen opens and again when we come back to it (after editing)
  const load = useCallback(() => {
    let cancelled = false;

    RoutineService.getById(id)
      .then((data) => {
        if (cancelled) return;
        setRoutine(data);
        setStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(error instanceof Error ? error.message : String(error));
        setStatus((current) => (current === 'ready' ? current : 'error'));
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  useFocusEffect(load);

  const retry = () => {
    setStatus('loading');
    load();
  };

  // Copies this ready-made routine into the user's own routines, then opens the copy
  const addToMyRoutines = async () => {
    if (!routine || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const copy = await RoutineService.copy(routine.id);
      router.replace({ pathname: '/routines/[id]', params: { id: copy.id } } as any);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Couldn't add the routine");
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    if (!routine) return;
    showAlert(`Delete "${routine.name}"?`, 'Workouts you have finished are kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setActionError(null);
          try {
            await RoutineService.remove(routine.id);
            router.back();
          } catch (error) {
            setActionError(error instanceof Error ? error.message : "Couldn't delete the routine");
            setBusy(false);
          }
        },
      },
    ]);
  };

  if (status === 'loading') {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#8CB5EC" />
        </View>
      </SafeAreaView>
    );
  }

  if (status === 'error' || !routine) {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-[#91A5C0] text-center">Couldn't load this routine.</Text>
          {loadError ? <Text className="text-[#F2A0A0] text-xs text-center mt-2">{loadError}</Text> : null}
          <TouchableOpacity
            onPress={retry}
            className="bg-[#719AD1] h-11 px-6 rounded-xl items-center justify-center mt-4"
          >
            <Text className="text-[#0B1422] font-bold">Try again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const muscles = topMuscles(routine, 4);
  const warmups = countWarmups(routine);
  const drops = countDrops(routine);
  // Rough time: 40 s per set plus its rest
  const seconds = routine.exercises.reduce((sum, item) => sum + item.sets.length * (40 + (item.restSeconds ?? 90)), 0);
  const minutes = seconds > 0 ? Math.max(5, Math.round(seconds / 60 / 5) * 5) : 0;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader
        right={
          !routine.isReadyMade ? (
            <View className="flex-row items-center gap-2">
              <TouchableOpacity
                onPress={() => router.push({ pathname: '/routine-editor', params: { id: routine.id } } as any)}
                disabled={busy}
                activeOpacity={0.8}
                className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center"
              >
                <Ionicons name="create-outline" size={19} color="#8CB5EC" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={confirmDelete}
                disabled={busy}
                activeOpacity={0.8}
                className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center"
              >
                <Ionicons name="trash-outline" size={18} color="#F2A0A0" />
              </TouchableOpacity>
              <ShareButton kind="ROUTINE" id={routine.id} name={routine.name} />
            </View>
          ) : undefined
        }
      />

      <ScrollView className="flex-1" contentContainerClassName="px-5 pt-5 pb-16" showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <HeroCard icon="barbell" iconSize={170}>
          <Text className="text-white/75 text-xs font-bold tracking-widest">{routine.isReadyMade ? 'READY-MADE ROUTINE' : 'MY ROUTINE'}</Text>
          <Text className="text-white text-3xl font-extrabold mt-2">{routine.name}</Text>
          {routine.description ? <Text className="text-white/80 text-sm mt-2 leading-5">{routine.description}</Text> : null}

          <View className="flex-row mt-5">
            <Stat value={routine.exercises.length} label="EXERCISES" color="#FFFFFF" />
            <Stat value={countSets(routine)} label="SETS" color={SET_STYLE.NORMAL.text} />
            {warmups > 0 && <Stat value={warmups} label="WARM-UP" color={SET_STYLE.WARMUP.text} />}
            {drops > 0 && <Stat value={drops} label="DROP" color={SET_STYLE.DROP.text} />}
          </View>

          <View className="flex-row flex-wrap mt-4">
            {minutes > 0 ? <Chip icon="time-outline" text={`~${minutes} min`} /> : null}
            {muscles.map((muscle) => (
              <Chip key={muscle} text={muscle.replace(/\b\w/g, (c) => c.toUpperCase())} />
            ))}
          </View>

          {routine.isReadyMade ? (
            <TouchableOpacity
              onPress={addToMyRoutines}
              disabled={busy}
              activeOpacity={0.85}
              className="bg-[#F1F5FB] h-12 rounded-xl flex-row items-center justify-center gap-2 mt-3"
            >
              {busy ? (
                <ActivityIndicator color="#0B1422" />
              ) : (
                <>
                  <Ionicons name="add-circle-outline" size={20} color="#0B1422" />
                  <Text className="text-[#0B1422] font-bold flex-shrink" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>Add to my routines</Text>
                </>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => startWorkout(router, routine.id)}
              disabled={busy}
              activeOpacity={0.85}
              className="bg-[#F1F5FB] h-12 rounded-xl flex-row items-center justify-center gap-2 mt-3"
            >
              <Ionicons name="play" size={17} color="#0B1422" />
              <Text className="text-[#0B1422] font-bold">Start workout</Text>
            </TouchableOpacity>
          )}
        </HeroCard>

        {actionError && <Text className="text-[#F2A0A0] text-xs text-center mt-3">{actionError}</Text>}

        {/* Reuse this routine elsewhere: My routines or any of the user's programs */}
        <TouchableOpacity
          onPress={() => setCopying(true)}
          disabled={busy}
          activeOpacity={0.85}
          className="flex-row items-center justify-center mt-3 h-11 rounded-xl bg-[#142238] border border-[#263B55]"
          style={{ gap: 8 }}
        >
          <Ionicons name="copy-outline" size={18} color="#8CB5EC" />
          <Text className="text-[#DCE6F4] font-semibold flex-shrink" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{routine.isReadyMade ? 'Add to one of my programs' : 'Copy to My routines or a program'}</Text>
        </TouchableOpacity>

        {/* Exercises */}
        <SectionTitle title="Exercises" hint="Tap one to see how to do it and your history." />

        {routine.exercises.length === 0 && (
          <View className="bg-[#142238] border border-[#263B55] rounded-2xl p-4">
            <Text className="text-[#91A5C0] text-sm">This routine has no exercises yet.</Text>
          </View>
        )}

        {routine.exercises.map((item, index) => {
          const accent = accentAt(index);
          const working = item.sets.filter((set) => set.setType !== 'WARMUP');
          const plan = working.length > 0 ? `${working.length} × ${repsText(working[0])} reps` : null;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() =>
                router.push({
                  pathname: '/exercises/[id]',
                  params: { id: item.exercise.id, setsJson: JSON.stringify(item.sets) },
                } as any)
              }
              activeOpacity={0.85}
              className="rounded-3xl overflow-hidden border border-[#263B55] mb-3"
            >
              <LinearGradient
                colors={['#142238', '#142238', `${accent}33`]}
                locations={[0, 0.6, 1]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />

              <View className="flex-row items-center p-3">
                {item.exercise.image ? (
                  <ZoomableImage uri={item.exercise.image} title={item.exercise.name} className="w-[76px] h-[76px] rounded-2xl bg-[#263B55]" />
                ) : (
                  <View className="w-[76px] h-[76px] rounded-2xl bg-[#263B55] items-center justify-center">
                    <Ionicons name="barbell-outline" size={24} color="#8CB5EC" />
                  </View>
                )}

                <View className="flex-1 ml-3 pr-6">
                  <Text className="text-[#F1F5FB] font-bold text-base" numberOfLines={2}>
                    {item.exercise.name}
                  </Text>
                  <Text className="text-[#91A5C0] text-xs mt-0.5 capitalize" numberOfLines={1}>
                    {[item.exercise.primaryMuscles[0], item.exercise.equipment ?? 'no equipment'].filter(Boolean).join(' • ')}
                  </Text>
                  <View className="flex-row items-center flex-wrap mt-1.5">
                    {plan ? (
                      <View className="flex-row items-center mr-3">
                        <Ionicons name="repeat" size={13} color={accent} />
                        <Text style={{ color: accent }} className="text-xs font-bold ml-1">
                          {plan}
                        </Text>
                      </View>
                    ) : null}
                    {item.restSeconds ? (
                      <View className="flex-row items-center">
                        <Ionicons name="timer-outline" size={13} color="#91A5C0" />
                        <Text className="text-[#91A5C0] text-xs ml-1">{formatClock(item.restSeconds)} rest</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>

              {item.sets.some((set) => set.setType !== 'NORMAL') ? (
                <View className="px-3 pb-3">
                  <SetTags sets={item.sets} />
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <CopyRoutineSheet visible={copying} routineId={routine.id} routineName={routine.name} onClose={() => setCopying(false)} />
    </SafeAreaView>
  );
}