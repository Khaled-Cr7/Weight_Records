import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { MACRO_COLORS, fmtG, fmtKcal, localDay, mondayOf, shiftDay, shortDate } from '@/lib/nutritionFormat';
import { NutritionService } from '@/services/nutritionService';
import type { RangeSummary } from '@/services/types/nutrition';
import { ApiError } from '@/lib/api';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CHART_HEIGHT = 170;

export default function NutritionWeek() {
  const router = useRouter();
  const thisMonday = mondayOf(localDay());
  const [weekStart, setWeekStart] = useState(thisMonday);
  const [data, setData] = useState<RangeSummary | null>(null);
  const [loadedWeek, setLoadedWeek] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const next = await NutritionService.summary(weekStart, shiftDay(weekStart, 6));
      setData(next);
      setLoadedWeek(weekStart);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the summary');
    }
  }, [weekStart]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const ready = data !== null && loadedWeek === weekStart;
  const today = localDay();
  const weekEnd = shiftDay(weekStart, 6);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(weekStart, i);
    const found = ready ? data.days.find((d) => d.date === date) : undefined;
    return { date, name: DAY_NAMES[i], kcal: found?.kcal ?? 0, protein: found?.protein ?? 0, carbs: found?.carbs ?? 0, fat: found?.fat ?? 0, logged: !!found };
  });
  const logged = days.filter((d) => d.logged);
  const goal = ready ? data.goal : null;
  const average = (pick: (d: (typeof days)[number]) => number) => (logged.length ? logged.reduce((sum, d) => sum + pick(d), 0) / logged.length : 0);
  const onTarget = goal ? logged.filter((d) => Math.abs(d.kcal - goal.calories) <= goal.calories * 0.1).length : 0;
  const top = goal ? Math.max(goal.calories * 1.25, ...days.map((d) => d.kcal)) : 1;

  const openDay = (date: string) => router.dismissTo({ pathname: '/(tabs)/nutrition', params: { date, t: String(Date.now()) } } as any);

  const nav = (delta: number) => setWeekStart(shiftDay(weekStart, delta * 7));

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Weekly summary" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }}>
        <View className="flex-row items-center justify-between mb-5">
          <TouchableOpacity onPress={() => nav(-1)} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center">
            <Ionicons name="chevron-back" size={20} color="#F1F5FB" />
          </TouchableOpacity>
          <View className="items-center">
            <Text className="text-[#F1F5FB] text-lg font-bold">
              {shortDate(weekStart)} – {shortDate(weekEnd)}
            </Text>
            {weekStart === thisMonday ? <Text className="text-[#8CB5EC] text-xs mt-0.5">This week</Text> : null}
          </View>
          <TouchableOpacity
            onPress={() => nav(1)}
            disabled={weekStart >= thisMonday}
            activeOpacity={0.8}
            className={`w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center ${weekStart >= thisMonday ? 'opacity-30' : ''}`}
          >
            <Ionicons name="chevron-forward" size={20} color="#F1F5FB" />
          </TouchableOpacity>
        </View>

        {!ready && !error ? <ActivityIndicator color="#8CB5EC" className="mt-10" /> : null}
        {error ? <Text className="text-[#F2A0A0] text-center mt-6">{error}</Text> : null}

        {ready && goal ? (
          <>
            <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-4 mb-4">
              <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mb-4">CALORIES PER DAY</Text>
              <View style={{ height: CHART_HEIGHT + 22 }}>
                <View style={{ height: CHART_HEIGHT }} className="flex-row items-end">
                  {days.map((d) => {
                    const height = Math.max(d.logged ? 6 : 3, (d.kcal / top) * CHART_HEIGHT);
                    const over = d.kcal > goal.calories * 1.1;
                    return (
                      <TouchableOpacity key={d.date} onPress={() => openDay(d.date)} activeOpacity={0.7} className="flex-1 items-center justify-end" style={{ height: CHART_HEIGHT }}>
                        {d.logged ? <Text className="text-[#91A5C0] text-[10px] mb-1">{fmtKcal(d.kcal)}</Text> : null}
                        <View style={{ width: '62%', height, borderRadius: 8, backgroundColor: d.logged ? (over ? MACRO_COLORS.over : MACRO_COLORS.kcal) : '#263B55' }} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {/* the goal line */}
                <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 22 + (goal.calories / top) * CHART_HEIGHT, height: 1, backgroundColor: '#5BD6A0', opacity: 0.7 }} />
                <View className="flex-row" style={{ height: 22, paddingTop: 6 }}>
                  {days.map((d) => (
                    <Text key={d.date} className={`flex-1 text-center text-xs ${d.date === today ? 'text-[#8CB5EC] font-bold' : 'text-[#7186A1]'}`}>
                      {d.name}
                    </Text>
                  ))}
                </View>
              </View>
              <Text className="text-[#5BD6A0] text-xs mt-3">Green line: your goal, {fmtKcal(goal.calories)} kcal. Tap a day to open it.</Text>
            </View>

            {logged.length === 0 ? (
              <Text className="text-[#7186A1] text-center mt-4">Nothing logged this week.</Text>
            ) : (
              <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-5">
                <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mb-1">DAILY AVERAGE</Text>
                <Text className="text-[#7186A1] text-xs mb-4">
                  Over the {logged.length} {logged.length === 1 ? 'day' : 'days'} you logged · {onTarget} within 10% of your calorie goal
                </Text>
                {[
                  { label: 'Calories', value: average((d) => d.kcal), goal: goal.calories, unit: 'kcal', color: MACRO_COLORS.kcal },
                  { label: 'Protein', value: average((d) => d.protein), goal: goal.protein, unit: 'g', color: MACRO_COLORS.protein },
                  { label: 'Carbs', value: average((d) => d.carbs), goal: goal.carbs, unit: 'g', color: MACRO_COLORS.carbs },
                  { label: 'Fat', value: average((d) => d.fat), goal: goal.fat, unit: 'g', color: MACRO_COLORS.fat },
                ].map((row) => (
                  <View key={row.label} className="mb-3">
                    <View className="flex-row justify-between mb-1.5">
                      <Text className="text-[#DCE6F4] font-semibold">{row.label}</Text>
                      <Text className="text-[#91A5C0]">
                        <Text className="text-[#F1F5FB] font-bold">{row.unit === 'kcal' ? fmtKcal(row.value) : fmtG(row.value)}</Text>
                        {` / ${row.unit === 'kcal' ? fmtKcal(row.goal) : row.goal} ${row.unit}`}
                      </Text>
                    </View>
                    <View style={{ height: 6, borderRadius: 6 }} className="bg-[#0B1422] overflow-hidden">
                      <View style={{ width: `${Math.min(1, row.value / row.goal) * 100}%`, height: 6, borderRadius: 6, backgroundColor: row.color }} />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}