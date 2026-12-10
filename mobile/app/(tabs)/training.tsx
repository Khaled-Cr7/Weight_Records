import React, { useCallback, useState } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { NameModal } from '@/components/NameModal';
import { ActiveWorkoutBanner } from '@/components/ActiveWorkoutBanner';
import { startWorkout } from '@/lib/startWorkout';
import { Chip, GRADIENTS, GradientTile, HeroCard, IconBubble, ProgramWideCard, SectionTitle, accentAt } from '@/components/ui/Design';
import { plural } from '@/lib/routineFormat';
import { ProgramService, RoutineService } from '@/services/programService';
import { StatsService, type NextRoutine } from '@/services/statsService';
import type { ProgramSummary, RoutineSummary } from '@/services/types/program';


export default function Training() {
  const router = useRouter();

  const [readyMade, setReadyMade] = useState<ProgramSummary[]>([]);
  const [myPrograms, setMyPrograms] = useState<ProgramSummary[]>([]);
  const [routines, setRoutines] = useState<RoutineSummary[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [creatingProgram, setCreatingProgram] = useState(false);
  const [next, setNext] = useState<NextRoutine | null>(null);
  const [starting, setStarting] = useState(false);

  // Loads when the tab is opened and again each time the user comes back to it
  const load = useCallback(() => {
    let cancelled = false;

    // The same "up next" routine as on Home (from the user's own history)
    StatsService.home()
      .then((stats) => !cancelled && setNext(stats.next))
      .catch(() => undefined);

    Promise.all([ProgramService.list(), RoutineService.list()])
      .then(([programList, routineList]) => {
        if (cancelled) return;
        setReadyMade(programList.readyMade);
        setMyPrograms(programList.mine);
        setRoutines(routineList);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus((current) => (current === 'ready' ? current : 'error'));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useFocusEffect(load);

  const retry = () => {
    setStatus('loading');
    load();
  };

  const openProgram = (id: string) => {
    router.push({ pathname: '/programs/[id]', params: { id } } as any);
  };

  // With no routines of their own yet, Quick start suggests Push / Pull / Legs (or the first ready-made program)
  const featured = readyMade.find((program) => /push.*pull.*legs|ppl/i.test(program.name)) ?? readyMade[0];

  const startNext = async () => {
    if (!next || starting) return;
    setStarting(true);
    await startWorkout(router, next.routineId);
    setStarting(false);
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScrollView className="flex-1" contentContainerClassName="px-5 pt-5 pb-32" showsVerticalScrollIndicator={false}>
        {/* Heading */}
        <View className="flex-row items-center mb-6">
          <View className="flex-1">
            <Text className="text-[#F1F5FB] text-3xl font-bold">Training</Text>
            <Text className="text-[#91A5C0] mt-1">Build strength. Stay consistent.</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/workout/history' as any)}
            activeOpacity={0.8}
            className="w-11 h-11 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center"
          >
            <Ionicons name="time-outline" size={20} color="#8CB5EC" />
          </TouchableOpacity>
        </View>

        <ActiveWorkoutBanner />

        {/* Quick start */}
        <HeroCard icon="flash" colors={GRADIENTS.hero}>
          <Text className="text-white/80 text-xs font-bold tracking-widest">QUICK START</Text>
          {next ? (
            <>
              <Text className="text-white text-3xl font-extrabold mt-2" numberOfLines={2}>
                {next.name}
              </Text>
              <Text className="text-white/80 text-sm mt-1">{next.reason}</Text>
              <View className="flex-row flex-wrap mt-4">
                {next.minutes > 0 ? <Chip icon="time-outline" text={`~${next.minutes} min`} /> : null}
                <Chip icon="barbell-outline" text={plural(next.exerciseCount, 'exercise')} />
                <Chip icon="layers-outline" text={plural(next.setCount, 'set')} />
              </View>
              <TouchableOpacity
                onPress={startNext}
                disabled={starting}
                activeOpacity={0.85}
                className="bg-[#F1F5FB] h-12 rounded-xl flex-row items-center justify-center gap-2 mt-3"
              >
                {starting ? <ActivityIndicator color="#0B1422" /> : <Ionicons name="play" size={17} color="#0B1422" />}
                <Text className="text-[#0B1422] font-bold">Start workout</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text className="text-white text-3xl font-extrabold mt-2">Ready for a workout?</Text>
              <Text className="text-white/80 text-sm mt-1 mb-5">Pick a program to follow, or just start lifting.</Text>
              {featured && (
                <TouchableOpacity
                  onPress={() => openProgram(featured.id)}
                  activeOpacity={0.85}
                  className="bg-[#F1F5FB] h-12 rounded-xl flex-row items-center justify-center gap-2"
                >
                  <Ionicons name="compass-outline" size={18} color="#0B1422" />
                  <Text className="text-[#0B1422] font-bold">Explore {featured.name}</Text>
                </TouchableOpacity>
              )}
            </>
          )}
          <TouchableOpacity onPress={() => startWorkout(router)} activeOpacity={0.8} className="flex-row items-center justify-center gap-1.5 mt-3 py-1">
            <Ionicons name="add-circle-outline" size={17} color="#FFFFFF" />
            <Text className="text-white font-semibold">or start an empty workout</Text>
          </TouchableOpacity>
        </HeroCard>

        {/* Library and programs */}
        <View className="flex-row mt-4" style={{ gap: 12 }}>
          <GradientTile title="Exercises" hint="Browse and search every exercise" icon="search" colors={GRADIENTS.ocean} onPress={() => router.push('/exercises' as any)} />
          <GradientTile title="Programs" hint="Ready-made training splits" icon="albums" colors={GRADIENTS.indigo} onPress={() => router.push('/programs' as any)} />
        </View>

        {status === 'loading' && (
          <View className="py-16 items-center">
            <ActivityIndicator color="#8CB5EC" />
          </View>
        )}

        {status === 'error' && (
          <View className="py-12 items-center">
            <Text className="text-[#91A5C0] text-sm text-center">Couldn't load your training. Check your connection.</Text>
            <TouchableOpacity onPress={retry} activeOpacity={0.8} className="bg-[#719AD1] h-10 px-6 rounded-xl items-center justify-center mt-4">
              <Text className="text-[#0B1422] font-bold">Try again</Text>
            </TouchableOpacity>
          </View>
        )}

        {status === 'ready' && (
          <>
            {/* My programs */}
            <SectionTitle title="My programs" action="New" onAction={() => setCreatingProgram(true)} />
            {myPrograms.length === 0 ? (
              <TouchableOpacity
                onPress={() => router.push('/programs' as any)}
                activeOpacity={0.85}
                className="rounded-3xl border border-dashed border-[#344C66] p-5 flex-row items-center"
              >
                <IconBubble icon="albums-outline" size={44} />
                <View className="flex-1 ml-4">
                  <Text className="text-[#F1F5FB] font-bold">No programs yet</Text>
                  <Text className="text-[#91A5C0] text-xs mt-1">Add a ready-made one or create your own.</Text>
                </View>
                <Ionicons name="arrow-forward" size={18} color="#8CB5EC" />
              </TouchableOpacity>
            ) : (
              myPrograms.map((program) => <ProgramWideCard key={program.id} program={program} height={140} onPress={() => openProgram(program.id)} />)
            )}

            {/* My routines (not inside a program) */}
            <SectionTitle title="My routines" hint="Routines that are not in a program" action="New" onAction={() => router.push('/routine-editor' as any)} />
            {routines.length === 0 ? (
              <TouchableOpacity
                onPress={() => router.push('/routine-editor' as any)}
                activeOpacity={0.85}
                className="rounded-3xl border border-dashed border-[#344C66] p-5 flex-row items-center"
              >
                <IconBubble icon="add" size={44} />
                <View className="flex-1 ml-4">
                  <Text className="text-[#F1F5FB] font-bold">Build a routine</Text>
                  <Text className="text-[#91A5C0] text-xs mt-1">Pick exercises, sets and reps once, then start it in one tap.</Text>
                </View>
              </TouchableOpacity>
            ) : (
              routines.map((routine, index) => {
                const accent = accentAt(index);
                return (
                  <TouchableOpacity
                    key={routine.id}
                    onPress={() => router.push({ pathname: '/routines/[id]', params: { id: routine.id } } as any)}
                    activeOpacity={0.85}
                    className="rounded-3xl overflow-hidden border border-[#263B55] mb-3"
                  >
                    <LinearGradient
                      colors={['#142238', '#142238', `${accent}40`]}
                      locations={[0, 0.55, 1]}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text style={{ position: 'absolute', right: 56, top: -6, fontSize: 64, lineHeight: 72, fontWeight: '800', color: `${accent}26` }}>
                      {String(index + 1).padStart(2, '0')}
                    </Text>
                    <View className="flex-row items-center p-4">
                      <LinearGradient
                        colors={[`${accent}55`, `${accent}22`]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{ width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Ionicons name="barbell" size={24} color="#F1F5FB" />
                      </LinearGradient>
                      <View className="flex-1 ml-4">
                        <Text className="text-[#F1F5FB] font-bold text-lg" numberOfLines={1}>
                          {routine.name}
                        </Text>
                        <Text className="text-[#91A5C0] text-xs mt-1" numberOfLines={1}>
                          {routine.description || plural(routine.exerciseCount, 'exercise')}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => startWorkout(router, routine.id)}
                        hitSlop={8}
                        activeOpacity={0.8}
                        className="w-10 h-10 rounded-full items-center justify-center"
                        style={{ backgroundColor: `${accent}40` }}
                      >
                        <Ionicons name="play" size={16} color="#F1F5FB" />
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <NameModal
        visible={creatingProgram}
        title="New program"
        submitLabel="Create"
        onClose={() => setCreatingProgram(false)}
        withIcon
        onSubmit={async (name, description, icon) => {
          const created = await ProgramService.create({ name, description, imageKey: icon });
          setCreatingProgram(false);
          openProgram(created.id);
        }}
        
      />
      
    </SafeAreaView>
  );
}