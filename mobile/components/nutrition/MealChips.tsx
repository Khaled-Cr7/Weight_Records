import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { MEALS, MEAL_INFO } from '@/lib/nutritionFormat';
import type { Meal } from '@/services/types/nutrition';

export function MealChips({ value, onChange }: { value: Meal; onChange: (meal: Meal) => void }) {
  return (
    <View className="flex-row flex-wrap mb-2">
      {MEALS.map((meal) => {
        const selected = meal === value;
        return (
          <TouchableOpacity
            key={meal}
            onPress={() => onChange(meal)}
            activeOpacity={0.8}
            className={`px-4 py-2.5 rounded-full mr-2 mb-2 border ${selected ? 'bg-[#719AD1] border-[#719AD1]' : 'bg-[#142238] border-[#263B55]'}`}
          >
            <Text className={`font-semibold ${selected ? 'text-[#0B1422]' : 'text-[#DCE6F4]'}`}>{MEAL_INFO[meal].label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}