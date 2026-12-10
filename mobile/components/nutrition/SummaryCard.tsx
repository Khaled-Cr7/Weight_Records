import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { MACRO_COLORS, fmtG, fmtKcal } from '@/lib/nutritionFormat';
import { Ring } from '@/components/charts/Ring';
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
    <View className="mb-2.5">
      <View className="flex-row justify-between mb-1">
        <Text className="text-[#DCE6F4] text-xs font-semibold">{label}</Text>
        <Text className="text-[#91A5C0] text-xs">
          <Text className={`font-bold ${over ? 'text-[#F2A0A0]' : 'text-[#F1F5FB]'}`}>{fmtG(value)}</Text>
          {` / ${goal} g`}
        </Text>
      </View>
      <Bar ratio={goal > 0 ? value / goal : 0} color={over ? MACRO_COLORS.over : color} height={5} />
    </View>
  );
}

// The big card at the top of the diary: a ring for calories, then protein / carbs / fat
export function SummaryCard({ data, onEditGoals, onCopyYesterday }: { data: DayData; onEditGoals: () => void; onCopyYesterday: () => void }) {
  const { goal, totals, remaining, isDefault } = data;
  const over = remaining.kcal < 0;

  return (
    <LinearGradient colors={['#1B2D4D', '#142238']} style={{ borderRadius: 28, padding: 20, borderWidth: 1, borderColor: '#263B55', marginBottom: 16, overflow: 'hidden' }}>
      <View className="flex-row items-center justify-between">
        <Text className="text-[#91A5C0] text-xs font-bold tracking-widest">TODAY'S CALORIES</Text>
        <TouchableOpacity onPress={onEditGoals} activeOpacity={0.8} className="bg-[#192C46] border border-[#344C66] rounded-full px-3.5 py-2">
          <Text className="text-[#DCE6F4] text-xs font-bold">{isDefault ? 'Set your goals' : 'Edit goals'}</Text>
        </TouchableOpacity>
      </View>

      <View className="flex-row items-center mt-3">
        <Ring progress={goal.calories > 0 ? totals.kcal / goal.calories : 0} size={128} stroke={11} color={over ? MACRO_COLORS.over : MACRO_COLORS.kcal}>
          <Text className={`text-3xl font-extrabold ${over ? 'text-[#F2A0A0]' : 'text-[#F1F5FB]'}`}>{fmtKcal(Math.abs(remaining.kcal))}</Text>
          <Text className="text-[#91A5C0] text-[11px]">{over ? 'kcal over' : 'kcal left'}</Text>
        </Ring>

        <View className="flex-1 ml-5">
          <View className="flex-row mb-4">
            <View className="flex-1">
              <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">EATEN</Text>
              <Text className="text-[#F1F5FB] text-lg font-bold mt-0.5">{fmtKcal(totals.kcal)}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-[#91A5C0] text-[10px] font-bold tracking-widest">GOAL</Text>
              <Text className="text-[#F1F5FB] text-lg font-bold mt-0.5">{fmtKcal(goal.calories)}</Text>
            </View>
          </View>
          <MacroRow label="Protein" value={totals.protein} goal={goal.protein} color={MACRO_COLORS.protein} />
          <MacroRow label="Carbs" value={totals.carbs} goal={goal.carbs} color={MACRO_COLORS.carbs} />
          <MacroRow label="Fat" value={totals.fat} goal={goal.fat} color={MACRO_COLORS.fat} />
        </View>
      </View>

      {isDefault ? <Text className="text-[#7186A1] text-xs mt-1">Using a starting goal. Set your own in Edit goals.</Text> : null}

      <TouchableOpacity onPress={onCopyYesterday} activeOpacity={0.8} className="flex-row items-center justify-center mt-3 pt-4 border-t border-[#263B55]">
        <Ionicons name="copy-outline" size={16} color="#8CB5EC" />
        <Text className="text-[#8CB5EC] font-bold ml-2">Copy yesterday's log</Text>
      </TouchableOpacity>
    </LinearGradient>
  );
}
