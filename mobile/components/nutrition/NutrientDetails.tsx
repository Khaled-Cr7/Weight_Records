import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { fmtG } from '@/lib/nutritionFormat';

export interface NutrientRow {
  label: string;
  value: number | null; // null = the food has no data for it
  unit: string;
}

// Fiber, sugar, sodium and so on. Anything the food has no data for shows "N/A".
export function NutrientDetails({ rows }: { rows: NutrientRow[] }) {
  return (
    <View className="bg-[#142238] border border-[#263B55] rounded-3xl px-4 py-2 mb-5">
      <Text className="text-[#91A5C0] text-xs font-bold tracking-widest pt-2 pb-1">MORE NUTRIENTS</Text>
      {rows.map((row, index) => (
        <View key={row.label} className={`flex-row justify-between py-3 ${index > 0 ? 'border-t border-[#263B55]' : ''}`}>
          <Text className="text-[#DCE6F4]">{row.label}</Text>
          {row.value === null ? <Text className="text-[#7186A1]">N/A</Text> : <Text className="text-[#F1F5FB] font-semibold">{`${fmtG(row.value)} ${row.unit}`}</Text>}
        </View>
      ))}
    </View>
  );
}