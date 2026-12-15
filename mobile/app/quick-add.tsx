import React, { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomButton from '@/components/CustomButton';
import { Field } from '@/components/nutrition/Field';
import { MealChips } from '@/components/nutrition/MealChips';
import { MEALS, MEAL_INFO, dayLabel, localDay, parseNumber } from '@/lib/nutritionFormat';
import { NutritionService } from '@/services/nutritionService';
import type { Meal } from '@/services/types/nutrition';
import { ApiError } from '@/lib/api';

import { showAlert, showToast } from '@/components/ui/Dialog';
// Log something by typing its calories (food search comes in the next step)
export default function QuickAdd() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' && params.date ? params.date : localDay();
  const startMeal = MEALS.includes(params.meal as Meal) ? (params.meal as Meal) : 'BREAKFAST';

  const [meal, setMeal] = useState<Meal>(startMeal);
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    const calories = parseNumber(kcal);
    if (!name.trim()) return setError('Give it a name');
    if (calories === null) return setError('Enter the calories');
    setSaving(true);
    setError('');
    try {
      await NutritionService.addManual({
        date,
        meal,
        name: name.trim(),
        kcal: calories,
        protein: parseNumber(protein) ?? undefined,
        carbs: parseNumber(carbs) ?? undefined,
        fat: parseNumber(fat) ?? undefined,
      });
      showToast(`Added ${name.trim()} to ${MEAL_INFO[meal].label.toLowerCase()}`);
      router.dismissTo('/(tabs)/nutrition' as any); // back to the diary
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not add that';
      setError(message);
      showAlert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Quick add" />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Text className="text-[#91A5C0] mb-4">Adding to {dayLabel(date).toLowerCase()}</Text>
          <MealChips value={meal} onChange={setMeal} />
          <View className="mt-3">
            <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Restaurant curry" maxLength={120} />
            <Field label="Calories" value={kcal} onChangeText={setKcal} placeholder="0" suffix="kcal" keyboard="decimal-pad" maxLength={6} />
            <Field label="Protein" optional value={protein} onChangeText={setProtein} placeholder="0" suffix="g" keyboard="decimal-pad" maxLength={5} />
            <Field label="Carbs" optional value={carbs} onChangeText={setCarbs} placeholder="0" suffix="g" keyboard="decimal-pad" maxLength={5} />
            <Field label="Fat" optional value={fat} onChangeText={setFat} placeholder="0" suffix="g" keyboard="decimal-pad" maxLength={5} />
          </View>
          {error ? <Text className="text-[#F2A0A0] mb-3">{error}</Text> : null}
          <CustomButton title="Add to diary" onPress={save} isLoading={saving} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}