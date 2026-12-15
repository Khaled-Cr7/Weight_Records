import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { fmtG, fmtKcal } from '@/lib/nutritionFormat';
import type { AnyFood } from '@/services/types/nutrition';

export function foodSubtitle(food: AnyFood): string {
  if (food.kind === 'FOOD') return `${fmtKcal(food.per100g.kcal)} kcal · P ${fmtG(food.per100g.protein)} g · per 100 g`;
  return `${fmtKcal(food.perServing.kcal)} kcal · P ${fmtG(food.perServing.protein)} g · ${food.servingLabel}`;
}

export function FoodRow({ food, onPress, right }: { food: AnyFood; onPress: () => void; right?: React.ReactNode }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} className="flex-row items-center bg-th-card border border-th-line rounded-2xl px-4 py-3 mb-2">
      <View className="flex-1 pr-2">
        <Text className="text-th-text font-semibold" numberOfLines={2}>
          {food.name}
        </Text>
        {food.brand ? (
          <Text className="text-th-accent text-xs mt-0.5" numberOfLines={1}>
            {food.brand}
          </Text>
        ) : null}
        <Text className="text-th-muted text-xs mt-0.5" numberOfLines={1}>
          {foodSubtitle(food)}
        </Text>
      </View>
      {right}
    </TouchableOpacity>
  );
}