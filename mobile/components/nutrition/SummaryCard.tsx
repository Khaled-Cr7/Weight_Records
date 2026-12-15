import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { MACRO_COLORS, fmtG, fmtKcal } from '@/lib/nutritionFormat';
import { Ring } from '@/components/charts/Ring';
import type { DayData } from '@/services/types/nutrition';

import { C } from '@/lib/theme';
function Bar({ ratio, color, height = 8 }: { ratio: number; color: string; height?: number }) {
  const width = `${Math.max(0, Math.min(1, ratio)) * 100}%` as `${number}%`;
  return (
    <View style={{ height, borderRadius: height }} className="bg-th-bg overflow-hidden">
      <View style={{ width, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

function MacroRow({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  const over = value > goal;
  return (
    <View className="mb-2.5">
      <View className="flex-row justify-between mb-1">
        <Text className="text-th-text2 text-xs font-semibold">{label}</Text>
        <Text className="text-th-muted text-xs">
          <Text className={`font-bold ${over ? 'text-th-red' : 'text-th-text'}`}>{fmtG(value)}</Text>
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
    <LinearGradient colors={[C.sum1, C.card]} style={{ borderRadius: 28, padding: 20, borderWidth: 1, borderColor: C.line, marginBottom: 16, overflow: 'hidden' }}>
      <View className="flex-row items-center justify-between">
        <Text className="text-th-muted text-xs font-bold tracking-widest">TODAY'S CALORIES</Text>
        <TouchableOpacity onPress={onEditGoals} activeOpacity={0.8} className="bg-th-card2 border border-th-line2 rounded-full px-3.5 py-2">
          <Text className="text-th-text2 text-xs font-bold">{isDefault ? 'Set your goals' : 'Edit goals'}</Text>
        </TouchableOpacity>
      </View>

      <View className="flex-row items-center mt-3">
        <Ring progress={goal.calories > 0 ? totals.kcal / goal.calories : 0} size={128} stroke={11} color={over ? MACRO_COLORS.over : MACRO_COLORS.kcal}>
          <Text className={`text-3xl font-extrabold ${over ? 'text-th-red' : 'text-th-text'}`}>{fmtKcal(Math.abs(remaining.kcal))}</Text>
          <Text className="text-th-muted text-[11px]">{over ? 'kcal over' : 'kcal left'}</Text>
        </Ring>

        <View className="flex-1 ml-5">
          <View className="flex-row mb-4">
            <View className="flex-1">
              <Text className="text-th-muted text-[10px] font-bold tracking-widest">EATEN</Text>
              <Text className="text-th-text text-lg font-bold mt-0.5">{fmtKcal(totals.kcal)}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-th-muted text-[10px] font-bold tracking-widest">GOAL</Text>
              <Text className="text-th-text text-lg font-bold mt-0.5">{fmtKcal(goal.calories)}</Text>
            </View>
          </View>
          <MacroRow label="Protein" value={totals.protein} goal={goal.protein} color={MACRO_COLORS.protein} />
          <MacroRow label="Carbs" value={totals.carbs} goal={goal.carbs} color={MACRO_COLORS.carbs} />
          <MacroRow label="Fat" value={totals.fat} goal={goal.fat} color={MACRO_COLORS.fat} />
        </View>
      </View>

      {isDefault ? <Text className="text-th-dim text-xs mt-1">Using a starting goal. Set your own in Edit goals.</Text> : null}

      <TouchableOpacity onPress={onCopyYesterday} activeOpacity={0.8} className="flex-row items-center justify-center mt-3 pt-4 border-t border-th-line">
        <Ionicons name="copy-outline" size={16} color={C.accent} />
        <Text className="text-th-accent font-bold ml-2">Copy yesterday's log</Text>
      </TouchableOpacity>
    </LinearGradient>
  );
}
