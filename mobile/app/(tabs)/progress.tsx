import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { BarChart, type Bar } from '@/components/charts/BarChart';
import { LineChart, type Point } from '@/components/charts/LineChart';
import { formatDuration, formatKg } from '@/lib/workoutFormat';
import { formatWeight, toDisplay, unitLabel, useWeightUnit } from '@/lib/units';
import { fmtKcal, localDay, shiftDay, shortDate } from '@/lib/nutritionFormat';
import { StatsService, type ProgressStats } from '@/services/statsService';
import { WorkoutService } from '@/services/workoutService';
import { NutritionService } from '@/services/nutritionService';
import type { ExerciseStats } from '@/services/types/workout';
import type { RangeSummary } from '@/services/types/nutrition';
import { useAuth } from '@/store/auth';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type WeekMetric = 'workouts' | 'volume' | 'sets' | 'time';
type LiftMetric = 'oneRm' | 'heaviest' | 'reps';

const RANGES = [
  { weeks: 8, label: '8 weeks' },
  { weeks: 12, label: '12 weeks' },
  { weeks: 26, label: '6 months' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDay = (iso: string) => {
  const date = new Date(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
};

// Epley, the same estimate the server uses
const oneRm = (kg: number, reps: number) => (reps === 1 ? kg : kg * (1 + reps / 30));

function Card({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-5 mt-4">
      <View className="flex-row items-center justify-between mb-4">
        <Text className="text-[#F1F5FB] text-lg font-bold">{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function Chips<T extends string | number>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} className="mb-4">
      {options.map((option) => {
        const on = option.key === value;
        return (
          <TouchableOpacity
            key={String(option.key)}
            onPress={() => onChange(option.key)}
            activeOpacity={0.85}
            className={`px-3.5 py-2 rounded-full border ${on ? 'bg-[#719AD1] border-[#719AD1]' : 'border-[#344C66]'}`}
          >
            <Text className={`text-xs font-bold ${on ? 'text-[#0B1422]' : 'text-[#DCE6F4]'}`} numberOfLines={1}>
              {option.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

function Tile({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View className="w-[48%] bg-[#142238] border border-[#263B55] rounded-2xl p-4 mb-3">
      <Ionicons name={icon} size={18} color="#8CB5EC" />
      <Text className="text-[#F1F5FB] text-xl font-bold mt-2" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text className="text-[#91A5C0] text-xs mt-0.5">{label}</Text>
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View className="items-center py-6">
      <Text className="text-[#7186A1] text-center">{text}</Text>
    </View>
  );
}

export default function Progress() {
  const router = useRouter();
  const unit = useWeightUnit();
  const weeklyGoal = useAuth((state) => state.user?.settings?.weeklyWorkoutGoal ?? 3);

  const [weeks, setWeeks] = useState(12);
  const [data, setData] = useState<ProgressStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [weekMetric, setWeekMetric] = useState<WeekMetric>('workouts');

  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const [exercise, setExercise] = useState<ExerciseStats | null>(null);
  const [liftMetric, setLiftMetric] = useState<LiftMetric>('oneRm');

  const [nutritionDays, setNutritionDays] = useState(7);
  const [nutrition, setNutrition] = useState<RangeSummary | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await StatsService.progress(weeks));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [weeks]);

  const loadNutrition = useCallback(async () => {
    const today = localDay();
    try {
      setNutrition(await NutritionService.summary(shiftDay(today, -(nutritionDays - 1)), today));
    } catch {
      setNutrition(null);
    }
  }, [nutritionDays]);

  useFocusEffect(
    useCallback(() => {
      void load();
      void loadNutrition();
    }, [load, loadNutrition])
  );

  // The first exercise in the list is chosen until the user picks one
  const chosen = exerciseId ?? data?.exercises[0]?.id ?? null;
  const chosenInfo = data?.exercises.find((item) => item.id === chosen) ?? null;

  useEffect(() => {
    if (!chosen) return;
    let cancelled = false;
    setExercise(null);
    WorkoutService.exerciseStats(chosen)
      .then((stats) => !cancelled && setExercise(stats))
      .catch(() => !cancelled && setExercise(null));
    return () => {
      cancelled = true;
    };
  }, [chosen]);

  useEffect(() => {
    if (chosenInfo?.bodyOnly) setLiftMetric('reps');
  }, [chosenInfo?.bodyOnly]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), loadNutrition()]);
    setRefreshing(false);
  };

  // ---- Week chart ----
  const weekBars: Bar[] = useMemo(() => {
    if (!data) return [];
    const every = data.weeks.length > 12 ? 4 : data.weeks.length > 8 ? 2 : 1;
    return data.weeks.map((week, index) => {
      const [y, m, d] = week.start.split('-').map(Number);
      const label = (data.weeks.length - 1 - index) % every === 0 ? `${d}/${m}` : '';
      const value =
        weekMetric === 'workouts' ? week.workouts : weekMetric === 'volume' ? week.volumeKg : weekMetric === 'sets' ? week.sets : week.seconds;
      return { label, value, detail: `Week of ${d} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ''}` };
    });
  }, [data, weekMetric]);

  const weekFormat = (value: number) =>
    weekMetric === 'workouts'
      ? `${value} ${value === 1 ? 'workout' : 'workouts'}`
      : weekMetric === 'volume'
        ? formatKg(value)
        : weekMetric === 'sets'
          ? `${value} sets`
          : formatDuration(value);

  // ---- Lift chart: the best set of each session (oldest first) ----
  const liftPoints: Point[] = useMemo(() => {
    if (!exercise) return [];
    return [...exercise.sessions]
      .reverse()
      .map((session): Point | null => {
        const working = session.sets.filter((set) => set.setType !== 'WARMUP' && set.reps !== null);
        if (working.length === 0) return null;
        let value = 0;
        for (const set of working) {
          const kg = set.weightKg ?? 0;
          const reps = set.reps ?? 0;
          const v = liftMetric === 'reps' ? reps : liftMetric === 'heaviest' ? kg : oneRm(kg, reps);
          value = Math.max(value, v);
        }
        if (liftMetric !== 'reps' && value <= 0) return null;
        // Weights are charted in the user's unit
        const shown = liftMetric === 'reps' ? value : toDisplay(value, unit);
        return { label: shortDay(session.date), value: shown, detail: `${shortDay(session.date)} · ${session.name}` };
      })
      .filter((point): point is Point => point !== null);
  }, [exercise, liftMetric, unit]);

  const liftFormat = (value: number) => (liftMetric === 'reps' ? `${value} reps` : `${Math.round(value * 10) / 10} ${unitLabel(unit)}`);

  // ---- Nutrition chart: every day in the range, empty days as zero ----
  const nutritionBars: Bar[] = useMemo(() => {
    const today = localDay();
    const byDay = new Map((nutrition?.days ?? []).map((day) => [day.date, day]));
    return Array.from({ length: nutritionDays }, (_, i) => {
      const date = shiftDay(today, i - (nutritionDays - 1));
      const day = byDay.get(date);
      const showLabel = nutritionDays <= 7 || (nutritionDays - 1 - i) % 5 === 0;
      const weekday = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
      return {
        label: showLabel ? (nutritionDays <= 7 ? weekday.slice(0, 2) : shortDate(date).split(' ')[0]) : '',
        value: day?.kcal ?? 0,
        detail: `${weekday} ${shortDate(date)}${day ? ` · P ${Math.round(day.protein)} g` : ''}`,
      };
    });
  }, [nutrition, nutritionDays]);

  const logged = (nutrition?.days ?? []).filter((day) => day.kcal > 0);
  const avgKcal = logged.length ? logged.reduce((sum, day) => sum + day.kcal, 0) / logged.length : 0;
  const avgProtein = logged.length ? logged.reduce((sum, day) => sum + day.protein, 0) / logged.length : 0;

  const totals = data?.totals;
  const maxMuscle = Math.max(1, ...(data?.muscles.map((m) => m.sets) ?? [1]));
  const rangeLabel = RANGES.find((r) => r.weeks === weeks)?.label.toLowerCase() ?? `${weeks} weeks`;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#8CB5EC" colors={['#719AD1']} />}
      >
        <Text className="text-[#F1F5FB] text-3xl font-bold">Progress</Text>
        <Text className="text-[#91A5C0] mt-1">
          {totals?.since ? `Training since ${new Date(totals.since).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Every rep counts.'}
        </Text>

        {failed && !data ? (
          <TouchableOpacity onPress={refresh} className="bg-[#142238] border border-[#263B55] rounded-2xl p-4 mt-5 flex-row items-center">
            <Ionicons name="cloud-offline-outline" size={20} color="#F2A0A0" />
            <Text className="text-[#DCE6F4] ml-3 flex-1">Couldn't load your progress. Tap to try again.</Text>
          </TouchableOpacity>
        ) : null}

        {!data && !failed ? (
          <View className="py-20 items-center">
            <ActivityIndicator color="#8CB5EC" />
          </View>
        ) : null}

        {data ? (
          <>
            {/* All-time totals */}
            <View className="flex-row flex-wrap justify-between mt-5">
              <Tile icon="barbell-outline" value={String(data.totals.workouts)} label="Workouts" />
              <Tile icon="time-outline" value={formatDuration(data.totals.seconds)} label="Time training" />
              <Tile icon="speedometer-outline" value={formatWeight(data.totals.volumeKg)} label="Weight lifted" />
              <Tile icon="layers-outline" value={`${data.totals.sets.toLocaleString()} / ${data.totals.reps.toLocaleString()}`} label="Sets / reps" />
            </View>

            {data.totals.workouts === 0 ? (
              <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-5 mt-1 items-center">
                <Ionicons name="stats-chart-outline" size={32} color="#8CB5EC" />
                <Text className="text-[#F1F5FB] font-bold text-base mt-3">Your charts start with your first workout</Text>
                <Text className="text-[#91A5C0] text-center mt-1">Finish a workout and your weekly training, lifts and muscles show up here.</Text>
                <TouchableOpacity onPress={() => router.push('/(tabs)/training')} activeOpacity={0.85} className="bg-[#719AD1] rounded-xl px-5 h-11 items-center justify-center mt-4">
                  <Text className="text-[#0B1422] font-bold">Go to Train</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Week by week */}
                <Card title="Week by week">
                  <Chips options={RANGES.map((r) => ({ key: r.weeks, label: r.label }))} value={weeks} onChange={setWeeks} />
                  <Chips
                    options={[
                      { key: 'workouts', label: 'Workouts' },
                      { key: 'volume', label: 'Weight lifted' },
                      { key: 'sets', label: 'Sets' },
                      { key: 'time', label: 'Time' },
                    ]}
                    value={weekMetric}
                    onChange={setWeekMetric}
                  />
                  <BarChart data={weekBars} format={weekFormat} goal={weekMetric === 'workouts' ? weeklyGoal : undefined} emptyText={`No workouts in the last ${rangeLabel}`} />
                  {weekMetric === 'workouts' ? (
                    <View className="flex-row items-center mt-3">
                      <View style={{ width: 14, height: 0, borderTopWidth: 2, borderColor: '#5BD6A0', borderStyle: 'dashed' }} />
                      <Text className="text-[#91A5C0] text-xs ml-2">Your weekly goal ({weeklyGoal})</Text>
                    </View>
                  ) : null}
                </Card>

                {/* One exercise over time */}
                <Card
                  title="Lift progress"
                  right={
                    chosen ? (
                      <TouchableOpacity onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: chosen } } as any)} hitSlop={8}>
                        <Text className="text-[#8CB5EC] text-sm font-semibold">Details</Text>
                      </TouchableOpacity>
                    ) : null
                  }
                >
                  {data.exercises.length === 0 ? (
                    <Empty text="No exercises logged yet." />
                  ) : (
                    <>
                      <Chips options={data.exercises.map((item) => ({ key: item.id, label: item.name }))} value={chosen ?? ''} onChange={setExerciseId} />
                      <Chips
                        options={
                          chosenInfo?.bodyOnly
                            ? [{ key: 'reps' as LiftMetric, label: 'Most reps' }]
                            : [
                                { key: 'oneRm' as LiftMetric, label: 'Est. 1 rep max' },
                                { key: 'heaviest' as LiftMetric, label: 'Heaviest' },
                                { key: 'reps' as LiftMetric, label: 'Most reps' },
                              ]
                        }
                        value={liftMetric}
                        onChange={setLiftMetric}
                      />
                      {exercise === null ? (
                        <View className="h-40 items-center justify-center">
                          <ActivityIndicator color="#8CB5EC" />
                        </View>
                      ) : (
                        <>
                          <LineChart data={liftPoints} format={liftFormat} emptyText="No working sets for this yet" />
                          {liftPoints.length === 1 ? <Text className="text-[#7186A1] text-xs mt-2">Do it again to see a trend.</Text> : null}
                          <View className="flex-row mt-4 pt-4 border-t border-[#263B55]">
                            <View className="flex-1">
                              <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">HEAVIEST</Text>
                              <Text className="text-[#F1F5FB] font-bold mt-1">
                                {exercise.records.heaviest ? `${formatWeight(exercise.records.heaviest.weightKg ?? 0)} x ${exercise.records.heaviest.reps}` : '-'}
                              </Text>
                            </View>
                            <View className="flex-1">
                              <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">EST. 1RM</Text>
                              <Text className="text-[#F1F5FB] font-bold mt-1">
                                {exercise.records.estimatedOneRepMaxKg !== null ? formatWeight(exercise.records.estimatedOneRepMaxKg) : '-'}
                              </Text>
                            </View>
                            <View className="flex-1">
                              <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">SESSIONS</Text>
                              <Text className="text-[#F1F5FB] font-bold mt-1">{exercise.totalSessions}</Text>
                            </View>
                          </View>
                        </>
                      )}
                    </>
                  )}
                </Card>

                {/* Muscles */}
                <Card title="Muscles trained" right={<Text className="text-[#91A5C0] text-xs">last {rangeLabel}</Text>}>
                  {data.muscles.length === 0 ? (
                    <Empty text={`No working sets in the last ${rangeLabel}.`} />
                  ) : (
                    data.muscles.slice(0, 8).map((item) => (
                      <View key={item.muscle} className="mb-3">
                        <View className="flex-row justify-between mb-1.5">
                          <Text className="text-[#DCE6F4] font-semibold capitalize">{item.muscle}</Text>
                          <Text className="text-[#91A5C0] text-xs">{item.sets} sets</Text>
                        </View>
                        <View className="h-2 bg-[#0B1422] rounded-full overflow-hidden">
                          <View style={{ width: `${(item.sets / maxMuscle) * 100}%` }} className="h-full bg-[#719AD1] rounded-full" />
                        </View>
                      </View>
                    ))
                  )}
                </Card>
              </>
            )}

            {/* Calories */}
            <Card title="Calories" right={<Text className="text-[#91A5C0] text-xs">goal {nutrition ? fmtKcal(nutrition.goal.calories) : '-'} kcal</Text>}>
              <Chips
                options={[
                  { key: 7, label: '7 days' },
                  { key: 30, label: '30 days' },
                ]}
                value={nutritionDays}
                onChange={setNutritionDays}
              />
              <BarChart
                data={nutritionBars}
                color="#5BD6A0"
                dim="#24504A"
                goal={nutrition?.goal.calories}
                format={(value) => `${fmtKcal(value)} kcal`}
                emptyText="Nothing logged in this time"
              />
              <View className="flex-row mt-4 pt-4 border-t border-[#263B55]">
                <View className="flex-1">
                  <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">AVG CALORIES</Text>
                  <Text className="text-[#F1F5FB] font-bold mt-1">{logged.length ? `${fmtKcal(avgKcal)} kcal` : '-'}</Text>
                </View>
                <View className="flex-1">
                  <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">AVG PROTEIN</Text>
                  <Text className="text-[#F1F5FB] font-bold mt-1">{logged.length ? `${Math.round(avgProtein)} g` : '-'}</Text>
                </View>
                <View className="flex-1">
                  <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">DAYS LOGGED</Text>
                  <Text className="text-[#F1F5FB] font-bold mt-1">
                    {logged.length}/{nutritionDays}
                  </Text>
                </View>
              </View>
              <Text className="text-[#7186A1] text-xs mt-3">Averages count only the days you logged food. The dashed line is your calorie goal.</Text>
            </Card>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
