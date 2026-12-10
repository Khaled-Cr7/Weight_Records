import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { MEAL_INFO, fmtG, fmtKcal } from '@/lib/nutritionFormat';
import type { DiaryEntry, MealGroup } from '@/services/types/nutrition';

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
    <View className="bg-[#142238] border border-[#263B55] rounded-3xl mb-4 overflow-hidden">
      <View className="flex-row items-center px-4 pt-4 pb-3">
        <View className="w-10 h-10 rounded-full bg-[#192C46] items-center justify-center">
          <Ionicons name={info.icon} size={20} color="#8CB5EC" />
        </View>
        <View className="flex-1 ml-3">
          <Text className="text-[#F1F5FB] text-lg font-bold">{info.label}</Text>
          {!empty ? (
            <Text className="text-[#91A5C0] text-xs mt-0.5">
              {fmtKcal(group.totals.kcal)} kcal · P {fmtG(group.totals.protein)} · C {fmtG(group.totals.carbs)} · F {fmtG(group.totals.fat)}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity onPress={onAdd} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#719AD1] items-center justify-center">
          <Ionicons name="add" size={24} color="#0B1422" />
        </TouchableOpacity>
      </View>

      {group.entries.map((entry) => (
        <TouchableOpacity
          key={entry.id}
          onPress={() => onOpen(entry)}
          onLongPress={() => onMenu(entry)}
          delayLongPress={350}
          activeOpacity={0.7}
          className="flex-row items-center px-4 py-3 border-t border-[#263B55]"
        >
          <View className="flex-1 pr-3">
            <Text className="text-[#F1F5FB] font-semibold" numberOfLines={1}>
              {entry.name}
            </Text>
            <Text className="text-[#91A5C0] text-xs mt-0.5" numberOfLines={1}>
              {[entry.brand, entry.amountLabel, `P ${fmtG(entry.protein)} g`].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Text className="text-[#DCE6F4] font-bold">{fmtKcal(entry.kcal)}</Text>
          <Text className="text-[#7186A1] text-xs ml-1">kcal</Text>
        </TouchableOpacity>
      ))}

      {empty ? (
        <View className="flex-row items-center justify-between px-4 pb-4">
          <Text className="text-[#7186A1]">Nothing logged</Text>
          <TouchableOpacity onPress={onCopyYesterday} activeOpacity={0.7}>
            <Text className="text-[#8CB5EC] font-semibold">Copy yesterday</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}