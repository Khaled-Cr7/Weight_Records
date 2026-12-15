import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomButton from '@/components/CustomButton';
import { Field } from '@/components/nutrition/Field';
import { carbsFromRemaining, fmtKcal, suggestMacros } from '@/lib/nutritionFormat';
import { NutritionService } from '@/services/nutritionService';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
const digits = (text: string) => text.replace(/[^0-9]/g, '');

export default function NutritionGoals() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    NutritionService.getGoal()
      .then(({ goal }) => {
        setCalories(String(goal.calories));
        setProtein(String(goal.protein));
        setCarbs(String(goal.carbs));
        setFat(String(goal.fat));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your goals'))
      .finally(() => setLoading(false));
  }, []);

  const kcal = Number(calories) || 0;

  const autoFill = () => {
    if (kcal < 500) return setError('Enter your calories first (at least 500)');
    const macros = suggestMacros(kcal);
    setProtein(String(macros.protein));
    setFat(String(macros.fat));
    setCarbs(String(macros.carbs));
    setError('');
  };

  const fillCarbs = () => {
    if (kcal < 500) return setError('Enter your calories first (at least 500)');
    if (!protein || !fat) return setError('Enter protein and fat first');
    setCarbs(String(carbsFromRemaining(kcal, Number(protein), Number(fat))));
    setError('');
  };

  // What the three macros add up to, compared with the calorie goal
  const complete = !!protein && !!carbs && !!fat;
  const macroKcal = Number(protein) * 4 + Number(carbs) * 4 + Number(fat) * 9;
  const gap = macroKcal - kcal;

  const save = async () => {
    if (!calories) return setError('Enter your calorie goal');
    if (!protein) return setError('Enter your protein goal');
    if (!carbs) return setError('Enter your carbs goal');
    if (!fat) return setError('Enter your fat goal');
    setSaving(true);
    setError('');
    try {
      await NutritionService.saveGoal({ calories: Number(calories), protein: Number(protein), carbs: Number(carbs), fat: Number(fat) });
      router.back();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not save your goals';
      setError(message);
      showAlert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title="Nutrition goals" />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        {loading ? (
          <ActivityIndicator color={C.accent} className="mt-10" />
        ) : (
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            <Text className="text-th-muted mb-5">Set what you aim to eat each day. The diary shows how much is left.</Text>
            <Field label="Calories" value={calories} onChangeText={(t) => setCalories(digits(t))} placeholder="e.g. 2400" suffix="kcal" keyboard="number-pad" maxLength={5} />

            <TouchableOpacity onPress={autoFill} activeOpacity={0.85} className="flex-row items-center justify-center bg-th-card2 border border-th-line2 rounded-2xl h-12 mb-5">
              <Ionicons name="sparkles-outline" size={18} color={C.accent} />
              <Text className="text-th-text2 font-bold ml-2">Auto-fill protein, carbs and fat</Text>
            </TouchableOpacity>

            <Field label="Protein" value={protein} onChangeText={(t) => setProtein(digits(t))} placeholder="e.g. 160" suffix="g" keyboard="number-pad" maxLength={3} />
            <Field label="Fat" value={fat} onChangeText={(t) => setFat(digits(t))} placeholder="e.g. 70" suffix="g" keyboard="number-pad" maxLength={3} />
            <Field label="Carbs" value={carbs} onChangeText={(t) => setCarbs(digits(t))} placeholder="e.g. 250" suffix="g" keyboard="number-pad" maxLength={4} />
            <TouchableOpacity onPress={fillCarbs} activeOpacity={0.7} className="self-start -mt-2 mb-4">
              <Text className="text-th-accent font-semibold">Fill carbs from the remaining calories</Text>
            </TouchableOpacity>

            {complete && kcal > 0 ? (
              <Text className={`mb-4 ${Math.abs(gap) <= Math.max(50, kcal * 0.05) ? 'text-th-green' : 'text-th-amber'}`}>
                Your macros add up to {fmtKcal(macroKcal)} kcal
                {Math.abs(gap) > Math.max(50, kcal * 0.05) ? ` (${fmtKcal(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'} your calorie goal)` : ''}
              </Text>
            ) : null}

            <Text className="text-th-dim text-xs mb-4">Auto-fill uses 30% of calories for protein, 25% for fat and the rest for carbs. You can change any number afterwards.</Text>

            {error ? <Text className="text-th-red mb-3">{error}</Text> : null}
            <CustomButton title="Save goals" onPress={save} isLoading={saving} />
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}