import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { MEAL_INFO, fmtG, fmtKcal } from '@/lib/nutritionFormat';
import type { DiaryEntry, MealGroup } from '@/services/types/nutrition';

import { C } from '@/lib/theme';
// One gradient per meal, from the app's blues
const MEAL_COLORS: Record<MealGroup['meal'], [string, string]> = {
  BREAKFAST: ['#3A86BF', '#6FB0E0'],
  LUNCH: ['#2E5A94', '#4E86C8'],
  DINNER: ['#28408A', '#5A62C2'],
  SNACKS: ['#26405F', '#5A7FA8'],
};

export function MealCard({
  group,
  onAdd,
  onOpen,
  onMenu,
  onCopyYesterday,
}: {
  group: MealGroup;
  onAdd: () => void;
  onOpen: (entry: DiaryEntry) => void;
  onMenu: (entry: DiaryEntry) => void;
  onCopyYesterday: () => void;
}) {
  const info = MEAL_INFO[group.meal];
  const empty = group.entries.length === 0;

  return (
    <View className="bg-th-card border border-th-line rounded-3xl mb-4 overflow-hidden">
      <View className="flex-row items-center px-4 pt-4 pb-3">
        <LinearGradient colors={MEAL_COLORS[group.meal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={info.icon.replace('-outline', '') as typeof info.icon} size={21} color="#FFFFFF" />
        </LinearGradient>
        <View className="flex-1 ml-3">
          <Text className="text-th-text text-lg font-bold">{info.label}</Text>
          {!empty ? (
            <Text className="text-th-muted text-xs mt-0.5">
              <Text className="text-th-text font-bold">{fmtKcal(group.totals.kcal)}</Text> kcal · P {fmtG(group.totals.protein)} · C {fmtG(group.totals.carbs)} · F {fmtG(group.totals.fat)}
            </Text>
          ) : (
            <Text className="text-th-dim text-xs mt-0.5">Nothing logged yet</Text>
          )}
        </View>
        <TouchableOpacity onPress={onAdd} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-th-primary items-center justify-center">
          <Ionicons name="add" size={24} color={C.ink} />
        </TouchableOpacity>
      </View>

      {group.entries.map((entry) => (
        <TouchableOpacity
          key={entry.id}
          onPress={() => onOpen(entry)}
          onLongPress={() => onMenu(entry)}
          delayLongPress={350}
          activeOpacity={0.7}
          className="flex-row items-center px-4 py-3 border-t border-th-line"
        >
          <View className="flex-1 pr-3">
            <Text className="text-th-text font-semibold" numberOfLines={1}>
              {entry.name}
            </Text>
            <Text className="text-th-muted text-xs mt-0.5" numberOfLines={1}>
              {[entry.brand, entry.amountLabel, `P ${fmtG(entry.protein)} g`].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Text className="text-th-text2 font-bold">{fmtKcal(entry.kcal)}</Text>
          <Text className="text-th-dim text-xs ml-1">kcal</Text>
        </TouchableOpacity>
      ))}

      {empty ? (
        <View className="px-4 pb-4">
          <TouchableOpacity onPress={onCopyYesterday} activeOpacity={0.7} className="self-start flex-row items-center border border-dashed border-th-line2 rounded-full px-3 py-1.5">
            <Ionicons name="copy-outline" size={13} color={C.accent} />
            <Text className="text-th-accent text-xs font-semibold ml-1.5">Copy yesterday's {info.label.toLowerCase()}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}