import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { MACRO_COLORS, fmtG, fmtKcal } from '@/lib/nutritionFormat';
import type { DayData } from '@/services/types/nutrition';

function Bar({ ratio, color, height = 8 }: { ratio: number; color: string; height?: number }) {
  const width = `${Math.max(0, Math.min(1, ratio)) * 100}%` as `${number}%`;
  return (
    <View style={{ height, borderRadius: height }} className="bg-[#0B1422] overflow-hidden">
      <View style={{ width, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

function MacroRow({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  const over = value > goal;
  return (
    <View className="mb-3">
      <View className="flex-row justify-between mb-1.5">
        <Text className="text-[#DCE6F4] font-semibold">{label}</Text>
        <Text className="text-[#91A5C0]">
          <Text className={`font-bold ${over ? 'text-[#F2A0A0]' : 'text-[#F1F5FB]'}`}>{fmtG(value)}</Text>
          {` / ${goal} g`}
        </Text>
      </View>
      <Bar ratio={goal > 0 ? value / goal : 0} color={over ? MACRO_COLORS.over : color} height={6} />
    </View>
  );
}

// The big card at the top of the diary: what is left today, plus protein / carbs / fat
export function SummaryCard({ data, onEditGoals, onCopyYesterday }: { data: DayData; onEditGoals: () => void; onCopyYesterday: () => void }) {
  const { goal, totals, remaining, isDefault } = data;
  const over = remaining.kcal < 0;

  return (
    <LinearGradient colors={['#1B2D4D', '#142238']} style={{ borderRadius: 28, padding: 20, borderWidth: 1, borderColor: '#263B55', marginBottom: 16 }}>
      <View className="flex-row items-start justify-between">
        <View>
          <Text className="text-[#91A5C0] text-xs font-bold tracking-widest">{over ? 'OVER YOUR GOAL BY' : 'CALORIES LEFT'}</Text>
          <Text className={`text-5xl font-extrabold mt-1 ${over ? 'text-[#F2A0A0]' : 'text-[#F1F5FB]'}`}>{fmtKcal(Math.abs(remaining.kcal))}</Text>
          <Text className="text-[#91A5C0] mt-1">kcal</Text>
        </View>
        <TouchableOpacity onPress={onEditGoals} activeOpacity={0.8} className="bg-[#192C46] border border-[#344C66] rounded-full px-3.5 py-2">
          <Text className="text-[#DCE6F4] text-xs font-bold">{isDefault ? 'Set your goals' : 'Edit goals'}</Text>
        </TouchableOpacity>
      </View>

      <View className="mt-4 mb-1">
        <Bar ratio={totals.kcal / goal.calories} color={over ? MACRO_COLORS.over : MACRO_COLORS.kcal} height={10} />
      </View>
      <Text className="text-[#91A5C0] text-xs mb-4">
        {fmtKcal(totals.kcal)} eaten · goal {fmtKcal(goal.calories)} kcal{isDefault ? ' (starting goal)' : ''}
      </Text>

      <MacroRow label="Protein" value={totals.protein} goal={goal.protein} color={MACRO_COLORS.protein} />
      <MacroRow label="Carbs" value={totals.carbs} goal={goal.carbs} color={MACRO_COLORS.carbs} />
      <MacroRow label="Fat" value={totals.fat} goal={goal.fat} color={MACRO_COLORS.fat} />

      <TouchableOpacity onPress={onCopyYesterday} activeOpacity={0.8} className="flex-row items-center justify-center mt-1 pt-4 border-t border-[#263B55]">
        <Ionicons name="copy-outline" size={16} color="#8CB5EC" />
        <Text className="text-[#8CB5EC] font-bold ml-2">Copy yesterday's log</Text>
      </TouchableOpacity>
    </LinearGradient>
  );
}