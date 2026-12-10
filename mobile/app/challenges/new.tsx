import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { StepperInput } from '@/components/StepperInput';
import { SocialService } from '@/services/socialService';
import { ChallengeService } from '@/services/challengeService';
import { useExercisePicker } from '@/store/exercisePicker';
import type { FriendRow } from '@/services/types/social';
import type { ChallengeKind, ChallengeMetric, LiftMeasure, NewChallenge } from '@/services/types/challenge';
import { KIND_ORDER, KINDS, MEASURES, METRICS, MUSCLES } from '@/lib/challengeFormat';
import { ApiError } from '@/lib/api';
import { toKg, unitLabel, useWeightUnit, weightStep } from '@/lib/units';

const RACE_DAYS = [3, 7, 14, 30, 60, 90];
const DEADLINE_DAYS = [7, 14, 30, 60, 90, 180];
const WEEKS = [1, 2, 4, 6, 8, 12];

function Label({ text, hint }: { text: string; hint?: string }) {
  return (
    <View className="mt-6 mb-2">
      <Text className="text-[#DCE6F4] text-sm font-bold">{text}</Text>
      {hint ? <Text className="text-[#7186A1] text-xs mt-0.5">{hint}</Text> : null}
    </View>
  );
}

function Chip({ label, on, onPress, color }: { label: string; on: boolean; onPress: () => void; color: string }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      style={on ? { backgroundColor: color, borderColor: color } : undefined}
      className={`px-4 h-10 rounded-full items-center justify-center border mr-2 mb-2 ${on ? '' : 'bg-[#142238] border-[#263B55]'}`}
    >
      <Text className={`text-sm font-bold capitalize ${on ? 'text-[#0B1422]' : 'text-[#DCE6F4]'}`}>{label}</Text>
    </TouchableOpacity>
  );
}

function Choice({ title, hint, on, onPress, color }: { title: string; hint: string; on: boolean; onPress: () => void; color: string }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      style={on ? { borderColor: color, backgroundColor: '#17294A' } : undefined}
      className={`flex-row items-center rounded-2xl p-3 mb-2 border ${on ? '' : 'bg-[#142238] border-[#263B55]'}`}
    >
      <View className="flex-1">
        <Text className="text-[#F1F5FB] font-bold">{title}</Text>
        <Text className="text-[#91A5C0] text-xs mt-0.5">{hint}</Text>
      </View>
      <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? '#5BD6A0' : '#566C88'} />
    </TouchableOpacity>
  );
}

const bump = (value: string, delta: number, min: number) => {
  const n = parseFloat(value.replace(',', '.')) || 0;
  return String(Math.max(min, Math.round((n + delta) * 100) / 100));
};

export default function NewChallenge() {
  const router = useRouter();
  const [kind, setKind] = useState<ChallengeKind | null>(null);
  const [name, setName] = useState('');

  // Settings (each kind uses the ones it needs)
  const [metric, setMetric] = useState<ChallengeMetric>('WORKOUTS');
  const [focus, setFocus] = useState<'ALL' | 'EXERCISE' | 'MUSCLE'>('ALL');
  const [muscle, setMuscle] = useState('chest');
  const [exercise, setExercise] = useState<{ id: string; name: string; bodyOnly: boolean } | null>(null);
  const [days, setDays] = useState(7);
  const [target, setTarget] = useState('');
  const unit = useWeightUnit();
  const startWeight = unit === 'LB' ? '225' : '100';
  const [weight, setWeight] = useState(startWeight);
  const [reps, setReps] = useState('1');
  const [measure, setMeasure] = useState<LiftMeasure>('HEAVIEST');
  const [perWeek, setPerWeek] = useState(5);
  const [weeks, setWeeks] = useState(4);
  const [lives, setLives] = useState(1);

  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      SocialService.overview()
        .then((o) => setFriends(o.friends))
        .catch(() => setFriends([]));
      // Back from the exercise library
      const chosen = useExercisePicker.getState().take();
      if (chosen.length > 0) {
        const bodyOnly = chosen[0].equipment === 'body only';
        setExercise({ id: chosen[0].id, name: chosen[0].name, bodyOnly });
        // Bodyweight exercises start as "reps only"; barbell lifts start at a normal weight
        setWeight((w) => (bodyOnly ? '0' : w === '0' ? startWeight : w));
        setMeasure((m) => (bodyOnly ? 'MOST_REPS' : m === 'MOST_REPS' ? 'HEAVIEST' : m));
      }
    }, [])
  );

  // Going back from the questions returns to the type list (also the Android back button)
  useFocusEffect(
    useCallback(() => {
      if (!kind) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setKind(null);
        return true;
      });
      return () => sub.remove();
    }, [kind])
  );

  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const pickExercise = () => router.push({ pathname: '/exercises', params: { pick: '1' } } as any);

  const look = kind ? KINDS[kind] : null;
  const accent = look?.accent ?? '#719AD1';
  const usesMetric = kind === 'RACE' || kind === 'TARGET_RACE' || kind === 'TEAM_GOAL';
  const usesLift = kind === 'FIRST_TO_LIFT' || kind === 'BEST_LIFT';
  const metricFound = METRICS.find((m) => m.key === metric);
  // Weight lifted is counted in the user's unit
  const metricInfo = metricFound && metric === 'VOLUME' ? { ...metricFound, unit: unitLabel(unit) } : metricFound;
  const canFocus = usesMetric && metric !== 'DURATION';

  const suggestion = (() => {
    switch (kind) {
      case 'RACE':
        return `Most ${metricInfo?.title.toLowerCase()}`;
      case 'STREAK':
        return `${perWeek} days a week`;
      case 'FIRST_TO_LIFT':
        return exercise?.bodyOnly && !(parseFloat(weight.replace(',', '.')) > 0) ? `${exercise.name} ${reps} reps` : `${exercise?.name ?? 'Lift'} ${weight} ${unitLabel(unit)}`;
      case 'BEST_LIFT':
        return `Best ${exercise?.name ?? 'lift'}`;
      case 'TARGET_RACE':
        return `Race to ${target || '...'} ${metricInfo?.unit ?? ''}`.trim();
      case 'TEAM_GOAL':
        return `Team goal: ${target || '...'} ${metricInfo?.unit ?? ''}`.trim();
      default:
        return '';
    }
  })().slice(0, 60);

  const create = async () => {
    if (!kind) return;
    if (picked.length === 0) return Alert.alert('Invite someone', 'Choose at least one friend.');

    const body: NewChallenge = {
      kind,
      name: name.trim() || suggestion,
      friendIds: picked,
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    };

    if (usesMetric) {
      body.metric = metric;
      if (canFocus && focus === 'EXERCISE') {
        if (!exercise) return Alert.alert('Choose an exercise', 'Pick the exercise to count.');
        body.exerciseId = exercise.id;
      }
      if (canFocus && focus === 'MUSCLE') body.muscle = muscle;
    }
    if (kind === 'RACE') body.days = days;
    if (kind === 'TARGET_RACE' || kind === 'TEAM_GOAL') {
      const value = parseFloat(target.replace(',', '.'));
      if (!value || value <= 0) return Alert.alert('Set the target', `Enter how many ${metricInfo?.unit} to reach.`);
      body.targetValue = metric === 'DURATION' ? value * 60 : metric === 'VOLUME' ? toKg(value, unit) : value; // minutes -> seconds, lb -> kg
      body.days = days;
    }
    if (usesLift) {
      if (!exercise) return Alert.alert('Choose an exercise', 'Pick the exercise for this challenge.');
      body.exerciseId = exercise.id;
      body.days = days;
    }
    if (kind === 'FIRST_TO_LIFT') {
      const w = parseFloat(weight.replace(',', '.'));
      const r = parseInt(reps, 10);
      const added = Number.isFinite(w) ? w : 0;
      if (exercise?.bodyOnly ? added < 0 : added <= 0) return Alert.alert('Set the weight', 'Enter the weight to lift.');
      body.targetValue = toKg(added, unit);
      body.targetReps = r > 0 ? r : 1;
    }
    if (kind === 'BEST_LIFT') body.liftMeasure = measure;
    if (kind === 'STREAK') {
      body.perWeek = perWeek;
      body.weeks = weeks;
      body.lives = lives;
    }

    setSaving(true);
    try {
      const { id } = await ChallengeService.create(body);
      router.replace({ pathname: '/challenges/[id]', params: { id } } as any);
    } catch (e) {
      Alert.alert('Could not create it', e instanceof ApiError ? e.message : 'Something went wrong');
      setSaving(false);
    }
  };

  // ----- Step 1: pick the kind of challenge -----
  if (!kind) {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader title="New challenge" />
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }}>
          <Text className="text-[#91A5C0] mb-4">What kind of challenge?</Text>
          <View className="flex-row flex-wrap justify-between">
            {KIND_ORDER.map((k) => {
              const item = KINDS[k];
              return (
                <TouchableOpacity key={k} onPress={() => setKind(k)} activeOpacity={0.85} style={{ width: '48.5%', marginBottom: 12 }}>
                  <LinearGradient colors={item.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 16, minHeight: 168, overflow: 'hidden' }}>
                    <View style={{ position: 'absolute', right: -12, bottom: -14, opacity: 0.18 }}>
                      <Ionicons name={item.icon} size={96} color="#FFFFFF" />
                    </View>
                    <View className="w-11 h-11 rounded-2xl bg-black/25 items-center justify-center">
                      <Ionicons name={item.icon} size={24} color="#FFFFFF" />
                    </View>
                    <Text className="text-white text-lg font-extrabold mt-3">{item.title}</Text>
                    <Text className="text-white/85 text-xs mt-1">{item.tagline}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ----- Step 2: the questions for this kind -----
  const chooseDays = (options: number[]) => (
    <View className="flex-row flex-wrap">
      {options.map((d) => (
        <Chip key={d} label={d % 30 === 0 && d >= 30 ? `${d / 30} ${d === 30 ? 'month' : 'months'}` : d === 7 ? '1 week' : d === 14 ? '2 weeks' : `${d} days`} on={days === d} onPress={() => setDays(d)} color={accent} />
      ))}
    </View>
  );

  const exerciseButton = (
    <TouchableOpacity onPress={pickExercise} activeOpacity={0.8} className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl p-4">
      <Ionicons name="barbell-outline" size={22} color={accent} />
      <Text className={`ml-3 flex-1 font-semibold ${exercise ? 'text-[#F1F5FB]' : 'text-[#7186A1]'}`} numberOfLines={1}>
        {exercise ? exercise.name : 'Choose an exercise'}
      </Text>
      <Ionicons name="chevron-forward" size={18} color="#7186A1" />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title={look?.title} onBack={() => setKind(null)} right={
        <TouchableOpacity onPress={() => setKind(null)} className="px-3 py-2">
          <Text className="text-[#8CB5EC] font-semibold">Change type</Text>
        </TouchableOpacity>
      } />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
          {look ? (
            <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, padding: 16 }}>
              <Text className="text-white/90 text-sm">{look.explain}</Text>
            </LinearGradient>
          ) : null}

          <Label text="Name" hint="Leave empty to use the suggestion" />
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={60}
            placeholder={suggestion}
            placeholderTextColor="#566C88"
            className="h-14 px-4 rounded-2xl bg-[#142238] border border-[#263B55] text-[#F1F5FB] text-base"
          />

          {usesMetric ? (
            <>
              <Label text={kind === 'RACE' ? 'What counts?' : kind === 'TARGET_RACE' ? 'What are you racing to?' : 'What is the goal made of?'} />
              {METRICS.map((m) => (
                <Choice key={m.key} title={m.title} hint={m.hint} on={metric === m.key} onPress={() => setMetric(m.key)} color={accent} />
              ))}

              {canFocus ? (
                <>
                  <Label text="Focus (optional)" hint="Count everything, or only one exercise or muscle" />
                  <View className="flex-row flex-wrap">
                    <Chip label="Everything" on={focus === 'ALL'} onPress={() => setFocus('ALL')} color={accent} />
                    <Chip label="One exercise" on={focus === 'EXERCISE'} onPress={() => setFocus('EXERCISE')} color={accent} />
                    <Chip label="One muscle" on={focus === 'MUSCLE'} onPress={() => setFocus('MUSCLE')} color={accent} />
                  </View>
                  {focus === 'EXERCISE' ? exerciseButton : null}
                  {focus === 'MUSCLE' ? (
                    <View className="flex-row flex-wrap">
                      {MUSCLES.map((m) => (
                        <Chip key={m} label={m} on={muscle === m} onPress={() => setMuscle(m)} color={accent} />
                      ))}
                    </View>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}

          {kind === 'TARGET_RACE' || kind === 'TEAM_GOAL' ? (
            <>
              <Label text={kind === 'TARGET_RACE' ? 'Target' : 'Team goal'} hint={`In ${metricInfo?.unit}`} />
              <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4">
                <TextInput
                  value={target}
                  onChangeText={setTarget}
                  keyboardType="decimal-pad"
                  placeholder={metric === 'VOLUME' ? '50000' : metric === 'WORKOUTS' ? '20' : '100'}
                  placeholderTextColor="#566C88"
                  className="flex-1 h-14 text-[#F1F5FB] text-xl font-bold"
                />
                <Text className="text-[#91A5C0] font-semibold">{metricInfo?.unit}</Text>
              </View>
            </>
          ) : null}

          {usesLift ? (
            <>
              <Label text="Exercise" />
              {exerciseButton}
            </>
          ) : null}

          {kind === 'FIRST_TO_LIFT' ? (
            <>
              <Label
                text="The lift to reach"
                hint={exercise?.bodyOnly ? 'Reps to reach. Leave the weight at 0 for bodyweight, or add weight for a harder target. Working sets only.' : 'Weight and reps. The set must be a working set (not a warm-up).'}
              />
              <View className="flex-row">
                <View className="flex-1 mr-2">
                  <Text className="text-[#91A5C0] text-xs mb-1">{exercise?.bodyOnly ? `ADDED ${unitLabel(unit).toUpperCase()}` : unitLabel(unit).toUpperCase()}</Text>
                  <StepperInput value={weight} onChangeText={setWeight} onMinus={() => setWeight(bump(weight, -weightStep(unit), 0))} onPlus={() => setWeight(bump(weight, weightStep(unit), 0))} decimal />
                </View>
                <View className="flex-1">
                  <Text className="text-[#91A5C0] text-xs mb-1">REPS</Text>
                  <StepperInput value={reps} onChangeText={setReps} onMinus={() => setReps(bump(reps, -1, 1))} onPlus={() => setReps(bump(reps, 1, 1))} maxLength={3} />
                </View>
              </View>
            </>
          ) : null}

          {kind === 'BEST_LIFT' ? (
            <>
              <Label text="What counts as best?" />
              {(exercise?.bodyOnly ? [...MEASURES].sort((a, b) => (a.key === 'MOST_REPS' ? -1 : b.key === 'MOST_REPS' ? 1 : 0)) : MEASURES).map((m) => (
                <Choice
                  key={m.key}
                  title={exercise?.bodyOnly && m.key === 'HEAVIEST' ? 'Heaviest added weight' : exercise?.bodyOnly && m.key === 'ONE_RM' ? 'Best estimated 1RM (added weight)' : m.title}
                  hint={exercise?.bodyOnly && m.key === 'MOST_REPS' ? 'Reps in one set, with or without added weight' : exercise?.bodyOnly ? 'Only sets with added weight count' : m.hint}
                  on={measure === m.key}
                  onPress={() => setMeasure(m.key)}
                  color={accent}
                />
              ))}
            </>
          ) : null}

          {kind === 'STREAK' ? (
            <>
              <Label text="Training days each week" hint="The rest of the week is rest" />
              <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl p-3">
                <TouchableOpacity onPress={() => setPerWeek(Math.max(1, perWeek - 1))} className="w-12 h-12 rounded-2xl bg-[#192C46] items-center justify-center">
                  <Ionicons name="remove" size={24} color="#DCE6F4" />
                </TouchableOpacity>
                <View className="flex-1 items-center">
                  <Text className="text-[#F1F5FB] text-3xl font-black">{perWeek}</Text>
                  <Text className="text-[#91A5C0] text-xs">
                    train · {7 - perWeek} rest
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setPerWeek(Math.min(7, perWeek + 1))} className="w-12 h-12 rounded-2xl bg-[#192C46] items-center justify-center">
                  <Ionicons name="add" size={24} color="#DCE6F4" />
                </TouchableOpacity>
              </View>
              <View className="flex-row justify-between mt-3">
                {Array.from({ length: 7 }, (_, i) => (
                  <View key={i} style={{ backgroundColor: i < perWeek ? '#5BD6A0' : '#142238', borderColor: '#263B55', borderWidth: i < perWeek ? 0 : 1 }} className="w-[13%] h-9 rounded-xl" />
                ))}
              </View>

              <Label text="How many weeks?" />
              <View className="flex-row flex-wrap">
                {WEEKS.map((w) => (
                  <Chip key={w} label={`${w} ${w === 1 ? 'week' : 'weeks'}`} on={weeks === w} onPress={() => setWeeks(w)} color={accent} />
                ))}
              </View>

              <Label text="Lives" hint="How many weekly targets can someone miss before they are out" />
              {[0, 1, 2].map((l) => (
                <Choice key={l} title={l === 0 ? 'No lives' : l === 1 ? '1 life' : '2 lives'} hint={l === 0 ? 'Miss one week and you are out' : `You can miss ${l} ${l === 1 ? 'week' : 'weeks'}, the next miss knocks you out`} on={lives === l} onPress={() => setLives(l)} color={accent} />
              ))}
              <Text className="text-[#7186A1] text-xs mt-1">It starts today. Days are counted in your local time.</Text>
            </>
          ) : null}

          {kind === 'RACE' ? (
            <>
              <Label text="How long?" hint="Starts now" />
              {chooseDays(RACE_DAYS)}
            </>
          ) : null}
          {kind === 'TARGET_RACE' || kind === 'TEAM_GOAL' || usesLift ? (
            <>
              <Label text="Deadline" hint={kind === 'FIRST_TO_LIFT' || kind === 'TARGET_RACE' ? 'If nobody gets there, it ends then' : 'Starts now'} />
              {chooseDays(DEADLINE_DAYS)}
            </>
          ) : null}

          <Label text={`Invite friends (${picked.length}/9)`} />
          {friends === null ? <ActivityIndicator color="#8CB5EC" /> : null}
          {friends && friends.length === 0 ? <Text className="text-[#91A5C0]">Add some friends first (Social tab).</Text> : null}
          {friends?.map((f) => {
            const on = picked.includes(f.user.id);
            return (
              <TouchableOpacity
                key={f.user.id}
                onPress={() => (on || picked.length < 9) && toggle(f.user.id)}
                activeOpacity={0.8}
                style={on ? { borderColor: accent, backgroundColor: '#17294A' } : undefined}
                className={`flex-row items-center rounded-2xl p-3 mb-2 border ${on ? '' : 'bg-[#142238] border-[#263B55]'}`}
              >
                <Avatar user={f.user} size={40} />
                <Text className="text-[#F1F5FB] font-semibold text-base ml-3 flex-1" numberOfLines={1}>
                  {f.user.displayName || f.user.username}
                </Text>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? '#5BD6A0' : '#566C88'} />
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            onPress={create}
            disabled={saving}
            activeOpacity={0.85}
            style={{ backgroundColor: accent }}
            className={`h-14 rounded-2xl items-center justify-center mt-6 ${saving ? 'opacity-50' : ''}`}
          >
            <Text className="text-[#0B1422] font-extrabold text-base">{saving ? 'Creating...' : 'Start challenge'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}