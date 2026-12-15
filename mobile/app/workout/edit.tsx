import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StepperInput } from '@/components/StepperInput';
import { QuickPickSheet } from '@/components/QuickPickSheet';
import { parseReps, parseWeight, round2, weightShown } from '@/lib/workoutInputs';
import { SET_STYLE } from '@/lib/setStyle';
import { sameWeight, toKg, unitLabel, useWeightUnit, weightInputText, weightStep } from '@/lib/units';
import { WorkoutService } from '@/services/workoutService';
import type { SetType } from '@/services/types/program';
import type { Workout, WorkoutExercise, WorkoutSet } from '@/services/types/workout';

import { showAlert } from '@/components/ui/Dialog';
const SET_TYPE_ORDER: SetType[] = ['NORMAL', 'WARMUP', 'DROP'];

type Inputs = Record<string, { weight: string; reps: string }>;

const inputsFor = (set: WorkoutSet) => ({
  weight: weightInputText(set.weightKg),
  reps: set.reps === null ? '' : String(set.reps),
});

// Edit a finished workout: every change is saved straight away
export default function EditWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useWeightUnit(); // redraw when the unit changes

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [inputs, setInputs] = useState<Inputs>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [nameText, setNameText] = useState('');
  const [notesText, setNotesText] = useState('');
  const [exerciseNotes, setExerciseNotes] = useState<Record<string, string>>({});
  const [weightOverride, setWeightOverride] = useState<Record<string, boolean>>({});
  const [pickFor, setPickFor] = useState<{ exerciseId: string; setId: string; field: 'weight' | 'reps' } | null>(null);
  const [busy, setBusy] = useState(false);
  const queues = useRef<Record<string, Promise<unknown>>>({});

  const apply = useCallback((next: Workout) => {
    setWorkout(next);
    setInputs((previous) => {
      const merged: Inputs = {};
      for (const exercise of next.exercises) for (const set of exercise.sets) merged[set.id] = previous[set.id] ?? inputsFor(set);
      return merged;
    });
  }, []);

  const load = useCallback(() => {
    setStatus('loading');
    WorkoutService.getById(id)
      .then((data) => {
        if (data.status !== 'COMPLETED') {
          router.replace({ pathname: '/workout/summary', params: { id: data.id } } as any);
          return;
        }
        apply(data);
        setNameText(data.name);
        setNotesText(data.notes ?? '');
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  }, [id, apply, router]);

  useEffect(() => {
    load();
  }, [load]);

  const updateSetLocal = (setId: string, change: Partial<WorkoutSet>) =>
    setWorkout((previous) =>
      previous
        ? {
            ...previous,
            exercises: previous.exercises.map((exercise) => ({
              ...exercise,
              sets: exercise.sets.map((set) => (set.id === setId ? { ...set, ...change } : set)),
            })),
          }
        : previous
    );

  const setRowMessage = (setId: string, message: string | null) =>
    setRowError((previous) => {
      const next = { ...previous };
      if (message) next[setId] = message;
      else delete next[setId];
      return next;
    });

  // Saves for the same set run in order so the last change wins
  const saveSet = (set: WorkoutSet, patch: Parameters<typeof WorkoutService.updateSet>[2]) => {
    if (!workout) return Promise.reject(new Error('No workout'));
    const run = (queues.current[set.id] ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const updated = await WorkoutService.updateSet(workout.id, set.id, patch);
        updateSetLocal(set.id, updated);
        return updated;
      });
    queues.current[set.id] = run;
    return run;
  };

  const runWorkoutRequest = async (request: () => Promise<Workout>, failMessage: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      apply(await request());
    } catch (e) {
      setError(e instanceof Error ? e.message : failMessage);
    } finally {
      setBusy(false);
    }
  };

  const saveName = async () => {
    if (!workout) return;
    const name = nameText.trim();
    if (name === '' || name === workout.name) {
      setNameText(workout.name);
      return;
    }
    try {
      await WorkoutService.update(workout.id, { name });
      setWorkout((previous) => (previous ? { ...previous, name } : previous));
    } catch (e) {
      setNameText(workout.name);
      setError(e instanceof Error ? e.message : "Couldn't rename the workout");
    }
  };

  const saveNotes = async () => {
    if (!workout) return;
    const notes = notesText.trim();
    if (notes === (workout.notes ?? '')) return;
    try {
      await WorkoutService.update(workout.id, { notes: notes === '' ? null : notes });
      setWorkout((previous) => (previous ? { ...previous, notes: notes === '' ? null : notes } : previous));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the note");
    }
  };

  const saveExerciseNote = async (exercise: WorkoutExercise) => {
    if (!workout) return;
    const text = (exerciseNotes[exercise.id] ?? exercise.notes ?? '').trim();
    if (text === (exercise.notes ?? '')) return;
    try {
      await WorkoutService.updateExercise(workout.id, exercise.id, { notes: text === '' ? null : text });
      setWorkout((previous) =>
        previous
          ? {
              ...previous,
              exercises: previous.exercises.map((item) => (item.id === exercise.id ? { ...item, notes: text === '' ? null : text } : item)),
            }
          : previous
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the note");
    }
  };


  // Names and notes save by themselves a moment after you stop typing, and always before you leave
  const flushNotes = async () => {
    await saveName();
    await saveNotes();
    if (workout) for (const exercise of workout.exercises) await saveExerciseNote(exercise);
  };

  useEffect(() => {
    if (!workout) return;
    const timer = setTimeout(() => {
      saveName();
    }, 700);
    return () => clearTimeout(timer);
  }, [nameText]);

  useEffect(() => {
    if (!workout) return;
    const timer = setTimeout(() => {
      saveNotes();
    }, 700);
    return () => clearTimeout(timer);
  }, [notesText]);

  useEffect(() => {
    if (!workout) return;
    const timer = setTimeout(() => {
      workout.exercises.forEach((exercise) => saveExerciseNote(exercise));
    }, 700);
    return () => clearTimeout(timer);
  }, [exerciseNotes]);

  // Saves typed numbers when the user leaves a box
  const commitInputs = async (set: WorkoutSet, showWeight: boolean) => {
    const typed = inputs[set.id];
    if (!typed) return;
    const weight = showWeight ? parseWeight(typed.weight) : null;
    const reps = parseReps(typed.reps);
    if (weight === 'bad' || reps === 'bad') return setRowMessage(set.id, 'Check the numbers');
    if (reps === null) return setRowMessage(set.id, 'A finished set needs its reps');
    const weightKg = weight === null ? null : toKg(weight);
    if (sameWeight(weightKg, set.weightKg) && reps === set.reps) return setRowMessage(set.id, null);
    try {
      await saveSet(set, { weightKg, reps });
      setRowMessage(set.id, null);
    } catch (e) {
      setRowMessage(set.id, e instanceof Error ? e.message : "Couldn't save the set");
    }
  };

  const step = (set: WorkoutSet, field: 'weight' | 'reps', direction: 1 | -1) => {
    const typed = inputs[set.id] ?? inputsFor(set);
    if (field === 'weight') {
      const parsed = parseWeight(typed.weight);
      const next = Math.max(0, round2((typeof parsed === 'number' ? parsed : 0) + direction * weightStep()));
      setInputs((previous) => ({ ...previous, [set.id]: { ...typed, weight: String(next) } }));
      saveSet(set, { weightKg: toKg(next) }).catch((e) => setRowMessage(set.id, e instanceof Error ? e.message : "Couldn't save the weight"));
    } else {
      const parsed = parseReps(typed.reps);
      const next = Math.min(999, Math.max(1, (typeof parsed === 'number' ? parsed : 0) + direction));
      setInputs((previous) => ({ ...previous, [set.id]: { ...typed, reps: String(next) } }));
      saveSet(set, { reps: next }).catch((e) => setRowMessage(set.id, e instanceof Error ? e.message : "Couldn't save the reps"));
    }
    setRowMessage(set.id, null);
  };

  // A value picked from the quick-pick grid
  const pickValue = (set: WorkoutSet, field: 'weight' | 'reps', value: number) => {
    const typed = inputs[set.id] ?? inputsFor(set);
    setInputs((previous) => ({ ...previous, [set.id]: { ...typed, [field]: String(value) } }));
    const change = field === 'weight' ? { weightKg: toKg(value) } : { reps: value };
    saveSet(set, change).catch((e) => setRowMessage(set.id, e instanceof Error ? e.message : "Couldn't save the set"));
    setRowMessage(set.id, null);
  };

  const cycleType = async (set: WorkoutSet) => {
    const next = SET_TYPE_ORDER[(SET_TYPE_ORDER.indexOf(set.setType) + 1) % SET_TYPE_ORDER.length];
    updateSetLocal(set.id, { setType: next });
    try {
      await saveSet(set, { setType: next });
    } catch (e) {
      updateSetLocal(set.id, { setType: set.setType });
      setError(e instanceof Error ? e.message : "Couldn't change the set type");
    }
  };

  const deleteSet = (set: WorkoutSet) => {
    if (!workout) return;
    showAlert('Delete this set?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => runWorkoutRequest(() => WorkoutService.removeSet(workout.id, set.id), "Couldn't delete the set") },
    ]);
  };

  const removeExercise = (exercise: WorkoutExercise) => {
    if (!workout) return;
    showAlert(`Remove ${exercise.exercise.name}?`, 'Its sets will be removed from this workout.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => runWorkoutRequest(() => WorkoutService.removeExercise(workout.id, exercise.id), "Couldn't remove the exercise") },
    ]);
  };

  const done = async () => {
    await flushNotes();
    router.back();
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
      <SafeAreaView className="flex-1 bg-[#0B1422] items-center justify-center px-8">
        <Text className="text-[#91A5C0] text-center">Couldn't load this workout.</Text>
        <TouchableOpacity onPress={load} className="bg-[#719AD1] h-11 px-6 rounded-xl items-center justify-center mt-4">
          <Text className="text-[#0B1422] font-bold">Try again</Text>
        </TouchableOpacity>
        {(() => {
        const pickExercise = pickFor ? workout?.exercises.find((item) => item.id === pickFor.exerciseId) : undefined;
        const pickSet = pickExercise?.sets.find((item) => item.id === pickFor?.setId);
        const field = pickFor?.field ?? 'reps';
        const typedNow = pickSet ? (inputs[pickSet.id] ?? inputsFor(pickSet)) : undefined;
        const parsedNow = field === 'weight' ? parseWeight(typedNow?.weight ?? '') : parseReps(typedNow?.reps ?? '');
        const setNumber = pickExercise && pickSet ? pickExercise.sets.findIndex((item) => item.id === pickSet.id) + 1 : 0;
        return (
          <QuickPickSheet
            visible={!!pickSet}
            kind={field}
            title={field === 'weight' ? `Weight (${unitLabel()})` : 'Reps'}
            subtitle={pickExercise ? `${pickExercise.exercise.name} · set ${setNumber}` : undefined}
            current={typeof parsedNow === 'number' ? parsedNow : null}
            suggested={null}
            step={weightStep()}
            unit={unitLabel()}
            defaultWeight={unitLabel() === 'lb' ? 45 : 20}
            onClose={() => setPickFor(null)}
            onPick={(value) => {
              if (pickSet) pickValue(pickSet, field, value);
              setPickFor(null);
            }}
          />
        );
      })()}
    </SafeAreaView>
    );
  }

  return (
    <View className="flex-1 bg-[#0B1422]">
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <View style={{ paddingTop: insets.top + 8, elevation: 6 }} className="bg-[#18294A] border-b border-[#2F4A74] px-5 pb-4">
          <View className="flex-row items-center">
            <TouchableOpacity
              onPress={done}
              activeOpacity={0.8}
              className="w-11 h-11 rounded-full bg-[#0F1B2E] border border-[#2F4A74] items-center justify-center"
            >
              <Ionicons name="arrow-back" size={22} color="#F1F5FB" />
            </TouchableOpacity>
            <View className="flex-1 mx-3">
              <Text className="text-[#8CB5EC] text-[10px] font-bold tracking-widest">EDITING WORKOUT</Text>
              <TextInput
                value={nameText}
                onChangeText={setNameText}
                onBlur={saveName}
                placeholder="Workout name"
                placeholderTextColor="#506680"
                maxLength={150}
                numberOfLines={1}
                className="text-[#F1F5FB] text-lg font-bold"
                style={{ padding: 0, height: 30 }}
              />
            </View>
            <TouchableOpacity onPress={done} activeOpacity={0.85} className="bg-[#719AD1] h-11 px-5 rounded-xl items-center justify-center">
              <Text className="text-[#0B1422] font-bold">Done</Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 120 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Text className="text-[#7186A1] text-xs mb-3">Changes are saved as you make them. Your routine isn't changed.</Text>

          <View className="flex-row items-start bg-[#142238] border border-[#263B55] rounded-2xl px-3 py-2">
            <Ionicons name="create-outline" size={18} color="#7186A1" style={{ marginTop: 4 }} />
            <TextInput
              value={notesText}
              onChangeText={setNotesText}
              onBlur={saveNotes}
              placeholder="Add a note about this workout..."
              placeholderTextColor="#506680"
              multiline
              maxLength={2000}
              className="flex-1 ml-2 text-[#DCE6F4] text-sm"
              style={{ padding: 0, minHeight: 28, maxHeight: 90 }}
            />
          </View>

          {error && <Text className="text-[#F2A0A0] text-sm mt-3">{error}</Text>}

          {workout.exercises.map((exercise) => {
            const showWeight = weightShown(exercise, weightOverride[exercise.id]);
            const isBodyOnly = exercise.exercise.equipment === 'body only';

            return (
              <View key={exercise.id} className="bg-[#142238] border border-[#263B55] rounded-3xl p-3 mt-4">
                <View className="flex-row items-center">
                  <TouchableOpacity
                    onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: exercise.exercise.id } } as any)}
                    activeOpacity={0.8}
                    className="flex-1 flex-row items-center"
                  >
                    {exercise.exercise.image ? (
                      <Image source={{ uri: exercise.exercise.image }} className="w-14 h-14 rounded-xl bg-[#263B55]" resizeMode="cover" />
                    ) : (
                      <View className="w-14 h-14 rounded-xl bg-[#263B55] items-center justify-center">
                        <Ionicons name="barbell-outline" size={20} color="#8CB5EC" />
                      </View>
                    )}
                    <Text className="flex-1 mx-3 text-[#F1F5FB] font-bold text-base" numberOfLines={2}>
                      {exercise.exercise.name}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => removeExercise(exercise)} hitSlop={8} className="w-10 h-10 items-center justify-center">
                    <Ionicons name="trash-outline" size={20} color="#F2A0A0" />
                  </TouchableOpacity>
                </View>

                {isBodyOnly && (
                  <TouchableOpacity
                    onPress={() => setWeightOverride((previous) => ({ ...previous, [exercise.id]: !showWeight }))}
                    activeOpacity={0.7}
                    className="self-start h-9 px-3 rounded-xl bg-[#0B1422] border border-[#263B55] flex-row items-center mt-3"
                  >
                    <Ionicons name={showWeight ? 'body-outline' : 'barbell-outline'} size={15} color="#8CB5EC" />
                    <Text className="text-[#DCE6F4] text-xs font-semibold ml-1.5">{showWeight ? 'Bodyweight only' : 'Add weight'}</Text>
                  </TouchableOpacity>
                )}

                <View className="flex-row items-start bg-[#0F1B2E] border border-[#1C2E47] rounded-xl px-3 py-2 mt-3">
                  <Ionicons name="bulb-outline" size={16} color="#7186A1" style={{ marginTop: 3 }} />
                  <TextInput
                    value={exerciseNotes[exercise.id] ?? exercise.notes ?? ''}
                    onChangeText={(text) => setExerciseNotes((previous) => ({ ...previous, [exercise.id]: text }))}
                    onBlur={() => saveExerciseNote(exercise)}
                    placeholder="Note for this exercise"
                    placeholderTextColor="#506680"
                    multiline
                    maxLength={500}
                    className="flex-1 ml-2 text-[#DCE6F4] text-sm"
                    style={{ padding: 0, minHeight: 22, maxHeight: 80 }}
                  />
                </View>

                {exercise.sets.map((set, index) => {
                  const style = SET_STYLE[set.setType];
                  const number = exercise.sets.slice(0, index + 1).filter((item) => item.setType === 'NORMAL').length;
                  const typed = inputs[set.id] ?? inputsFor(set);
                  const message = rowError[set.id];

                  return (
                    <View key={set.id} className="rounded-2xl p-2 mt-2 border" style={{ backgroundColor: '#0F1B2E', borderColor: '#1C2E47' }}>
                      <View className="flex-row items-center gap-2">
                        <TouchableOpacity
                          onPress={() => cycleType(set)}
                          activeOpacity={0.8}
                          style={{ minWidth: 44, backgroundColor: style.bg, borderColor: style.border, borderWidth: 1 }}
                          className="h-9 px-2 rounded-xl items-center justify-center"
                        >
                          <Text style={{ color: style.text }} className="font-bold">
                            {set.setType === 'NORMAL' ? number : set.setType === 'WARMUP' ? 'W' : 'D'}
                          </Text>
                        </TouchableOpacity>
                        <Text className="text-[#7186A1] text-xs flex-1">Tap the number to change the type</Text>
                        <TouchableOpacity
                          onPress={() => deleteSet(set)}
                          activeOpacity={0.7}
                          className="w-9 h-9 rounded-xl bg-[#0B1422] border border-[#4A2A33] items-center justify-center"
                        >
                          <Ionicons name="trash-outline" size={17} color="#F2A0A0" />
                        </TouchableOpacity>
                      </View>

                      <View className="flex-row items-center gap-2 mt-2">
                        {showWeight && <Text style={{ flex: 1 }} className="text-center text-[#7186A1] text-[10px] font-bold tracking-widest">{unitLabel().toUpperCase()}</Text>}
                        <Text style={{ flex: 1 }} className="text-center text-[#7186A1] text-[10px] font-bold tracking-widest">REPS</Text>
                      </View>
                      <View className="flex-row items-center gap-2 mt-1">
                        {showWeight && (
                          <View style={{ flex: 1 }}>
                            <StepperInput
                              value={typed.weight}
                              placeholder="0"
                              decimal
                              onChangeText={(text) => setInputs((previous) => ({ ...previous, [set.id]: { ...typed, weight: text } }))}
                              onBlur={() => commitInputs(set, showWeight)}
                              onMinus={() => step(set, 'weight', -1)}
                              onPlus={() => step(set, 'weight', 1)}
                              onPressValue={() => setPickFor({ exerciseId: exercise.id, setId: set.id, field: 'weight' })}
                            />
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <StepperInput
                            value={typed.reps}
                            placeholder="0"
                            maxLength={3}
                            onChangeText={(text) => setInputs((previous) => ({ ...previous, [set.id]: { ...typed, reps: text } }))}
                            onBlur={() => commitInputs(set, showWeight)}
                            onMinus={() => step(set, 'reps', -1)}
                            onPlus={() => step(set, 'reps', 1)}
                            onPressValue={() => setPickFor({ exerciseId: exercise.id, setId: set.id, field: 'reps' })}
                          />
                        </View>
                      </View>

                      {message ? <Text className="text-[#F2A0A0] text-xs mt-2 ml-1">{message}</Text> : null}
                    </View>
                  );
                })}

                <TouchableOpacity
                  onPress={() => runWorkoutRequest(() => WorkoutService.addSet(workout.id, exercise.id), "Couldn't add the set")}
                  activeOpacity={0.8}
                  className="h-12 rounded-xl bg-[#263B55] flex-row items-center justify-center gap-1 mt-3"
                >
                  <Ionicons name="add" size={18} color="#DCE6F4" />
                  <Text className="text-[#DCE6F4] text-sm font-semibold">Add set</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}