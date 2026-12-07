import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ActionSheet, type SheetAction } from '@/components/chat/ActionSheet';
import { MealCard } from '@/components/nutrition/MealCard';
import { SummaryCard } from '@/components/nutrition/SummaryCard';
import { dayLabel, localDay, shiftDay } from '@/lib/nutritionFormat';
import { NutritionService } from '@/services/nutritionService';
import type { DayData, DiaryEntry, Meal } from '@/services/types/nutrition';
import { ApiError } from '@/lib/api';

export default function Nutrition() {
  const router = useRouter();
  const [date, setDate] = useState(localDay());
  const [data, setData] = useState<DayData | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [entryMenu, setEntryMenu] = useState<DiaryEntry | null>(null);
  const request = useRef(0);

  // The weekly summary opens a tapped day here (t makes tapping the same day twice still work)
  const jump = useLocalSearchParams<{ date?: string; t?: string }>();
  useEffect(() => {
    if (typeof jump.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(jump.date)) setDate(jump.date);
  }, [jump.date, jump.t]);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const next = await NutritionService.day(date);
      if (id !== request.current) return; // a newer day was opened meanwhile
      setData(next);
      setError('');
    } catch (e) {
      if (id !== request.current) return;
      setError(e instanceof ApiError ? e.message : 'Could not load your diary');
    }
  }, [date]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const shown = data && data.date === date ? data : null;
  const today = localDay();

  const goals = () => router.push('/nutrition-goals' as any);
  const add = (meal: Meal) => router.push({ pathname: '/food-search', params: { date, meal } } as any);
  const open = (entry: DiaryEntry) => router.push({ pathname: '/diary-entry', params: { id: entry.id, date } } as any);

  const remove = (entry: DiaryEntry) => {
    Alert.alert('Delete entry', `Remove "${entry.name}" from your diary?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await NutritionService.remove(entry.id);
            await load();
          } catch (e) {
            Alert.alert('Error', e instanceof ApiError ? e.message : 'Could not delete the entry');
          }
        },
      },
    ]);
  };

  const doCopy = async (fromMeal?: Meal) => {
    try {
      await NutritionService.copy({ fromDate: shiftDay(date, -1), toDate: date, fromMeal });
      await load();
    } catch (e) {
      Alert.alert('Nothing copied', e instanceof ApiError ? e.message : 'Could not copy yesterday');
    }
  };

  const copyYesterday = (fromMeal?: Meal) => {
    const hasEntries = !!shown && (fromMeal ? shown.meals.find((m) => m.meal === fromMeal)?.entries.length : shown.meals.some((m) => m.entries.length > 0));
    if (hasEntries) {
      Alert.alert('Copy yesterday', 'This already has entries. Copy anyway?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Copy', onPress: () => void doCopy(fromMeal) },
      ]);
    } else {
      void doCopy(fromMeal);
    }
  };

  const entryActions: SheetAction[] = entryMenu
    ? [
        { label: 'Edit', icon: 'create-outline', onPress: () => open(entryMenu) },
        { label: 'Delete', icon: 'trash-outline', danger: true, onPress: () => remove(entryMenu) },
      ]
    : [];

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]" edges={['top']}>
      <View className="flex-row items-center px-5 pt-4">
        <Text className="text-[#F1F5FB] text-3xl font-bold flex-1">Nutrition</Text>
        {[
          { icon: 'copy-outline', label: "Copy yesterday's meals", onPress: () => copyYesterday() },
          { icon: 'stats-chart-outline', label: 'Weekly summary', onPress: () => router.push('/nutrition-week' as any) },
          { icon: 'flag-outline', label: 'Nutrition goals', onPress: goals },
          { icon: 'information-circle-outline', label: 'Data sources', onPress: () => router.push('/data-sources' as any) },
        ].map((item) => (
          <TouchableOpacity
            key={item.label}
            onPress={item.onPress}
            activeOpacity={0.8}
            accessibilityLabel={item.label}
            className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center ml-2"
          >
            <Ionicons name={item.icon as React.ComponentProps<typeof Ionicons>['name']} size={19} color="#DCE6F4" />
          </TouchableOpacity>
        ))}
      </View>

      <View className="flex-row items-center justify-between px-5 mt-4 mb-3">
        <TouchableOpacity onPress={() => setDate(shiftDay(date, -1))} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center">
          <Ionicons name="chevron-back" size={20} color="#F1F5FB" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setDate(today)} activeOpacity={date === today ? 1 : 0.7} className="items-center">
          <Text className="text-[#F1F5FB] text-lg font-bold">{dayLabel(date)}</Text>
          {date !== today ? <Text className="text-[#8CB5EC] text-xs mt-0.5">Back to today</Text> : null}
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setDate(shiftDay(date, 1))} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center">
          <Ionicons name="chevron-forward" size={20} color="#F1F5FB" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 130 }}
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
        {!shown && !error ? <ActivityIndicator color="#8CB5EC" className="mt-10" /> : null}
        {!shown && error ? (
          <View className="items-center mt-10">
            <Text className="text-[#F2A0A0] text-center">{error}</Text>
            <TouchableOpacity onPress={load} className="mt-3 bg-[#192C46] border border-[#344C66] px-5 py-2.5 rounded-full">
              <Text className="text-[#DCE6F4] font-bold">Try again</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {shown ? (
          <>
            <SummaryCard data={shown} onEditGoals={goals} />
            {shown.meals.map((group) => (
              <MealCard
                key={group.meal}
                group={group}
                onAdd={() => add(group.meal)}
                onOpen={open}
                onMenu={setEntryMenu}
                onCopyYesterday={() => copyYesterday(group.meal)}
              />
            ))}
          </>
        ) : null}
      </ScrollView>

      <ActionSheet visible={!!entryMenu} title={entryMenu?.name} actions={entryActions} onClose={() => setEntryMenu(null)} />
    </SafeAreaView>
  );
}