import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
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

function MacroRow({ label, value, goal, color }: { label: string; value: number; goal: number | null; color: string }) {
  const over = goal !== null && goal > 0 && value > goal;
  return (
    <View className="mb-3">
      <View className="flex-row justify-between mb-1.5">
        <Text className="text-[#DCE6F4] font-semibold">{label}</Text>
        <Text className="text-[#91A5C0]">
          <Text className={`font-bold ${over ? 'text-[#F2A0A0]' : 'text-[#F1F5FB]'}`}>{fmtG(value)}</Text>
          {goal !== null ? ` / ${goal} g` : ' g'}
        </Text>
      </View>
      {goal !== null && goal > 0 ? <Bar ratio={value / goal} color={over ? MACRO_COLORS.over : color} height={6} /> : null}
    </View>
  );
}

// The big card at the top of the diary: what is left today, plus protein / carbs / fat
export function SummaryCard({ data, onEditGoals }: { data: DayData; onEditGoals: () => void }) {
  const { goal, totals, remaining } = data;
  const over = remaining !== null && remaining.kcal < 0;

  return (
    <LinearGradient colors={['#1B2D4D', '#142238']} style={{ borderRadius: 28, padding: 20, borderWidth: 1, borderColor: '#263B55', marginBottom: 16 }}>
      {goal && remaining ? (
        <>
          <View className="flex-row items-start justify-between">
            <View>
              <Text className="text-[#91A5C0] text-xs font-bold tracking-widest">{over ? 'OVER YOUR GOAL BY' : 'CALORIES LEFT'}</Text>
              <Text className={`text-5xl font-extrabold mt-1 ${over ? 'text-[#F2A0A0]' : 'text-[#F1F5FB]'}`}>{fmtKcal(Math.abs(remaining.kcal))}</Text>
              <Text className="text-[#91A5C0] mt-1">kcal</Text>
            </View>
            <TouchableOpacity onPress={onEditGoals} activeOpacity={0.8} className="bg-[#192C46] border border-[#344C66] rounded-full px-3.5 py-2">
              <Text className="text-[#DCE6F4] text-xs font-bold">Edit goals</Text>
            </TouchableOpacity>
          </View>

          <View className="mt-4 mb-1">
            <Bar ratio={totals.kcal / goal.calories} color={over ? MACRO_COLORS.over : MACRO_COLORS.kcal} height={10} />
          </View>
          <Text className="text-[#91A5C0] text-xs mb-4">
            {fmtKcal(totals.kcal)} eaten · goal {fmtKcal(goal.calories)} kcal
          </Text>

          <MacroRow label="Protein" value={totals.protein} goal={goal.protein} color={MACRO_COLORS.protein} />
          <MacroRow label="Carbs" value={totals.carbs} goal={goal.carbs} color={MACRO_COLORS.carbs} />
          <MacroRow label="Fat" value={totals.fat} goal={goal.fat} color={MACRO_COLORS.fat} />
        </>
      ) : (
        <>
          <Text className="text-[#91A5C0] text-xs font-bold tracking-widest">EATEN</Text>
          <Text className="text-[#F1F5FB] text-5xl font-extrabold mt-1">{fmtKcal(totals.kcal)}</Text>
          <Text className="text-[#91A5C0] mt-1 mb-4">kcal</Text>
          <MacroRow label="Protein" value={totals.protein} goal={null} color={MACRO_COLORS.protein} />
          <MacroRow label="Carbs" value={totals.carbs} goal={null} color={MACRO_COLORS.carbs} />
          <MacroRow label="Fat" value={totals.fat} goal={null} color={MACRO_COLORS.fat} />
          <TouchableOpacity onPress={onEditGoals} activeOpacity={0.85} className="mt-1 self-start bg-[#719AD1] px-5 py-3 rounded-full">
            <Text className="text-[#0B1422] font-bold">Set your goals</Text>
          </TouchableOpacity>
        </>
      )}
    </LinearGradient>
  );
}