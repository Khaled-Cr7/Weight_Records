import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomButton from '@/components/CustomButton';
import { Field } from '@/components/nutrition/Field';
import { NutritionService } from '@/services/nutritionService';
import { ApiError } from '@/lib/api';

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
      .then((goal) => {
        if (goal) {
          setCalories(String(goal.calories));
          setProtein(String(goal.protein));
          setCarbs(goal.carbs === null ? '' : String(goal.carbs));
          setFat(goal.fat === null ? '' : String(goal.fat));
        }
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your goals'))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    if (!calories) return setError('Enter your calorie goal');
    if (!protein) return setError('Enter your protein goal');
    setSaving(true);
    setError('');
    try {
      await NutritionService.saveGoal({
        calories: Number(calories),
        protein: Number(protein),
        carbs: carbs ? Number(carbs) : null,
        fat: fat ? Number(fat) : null,
      });
      router.back();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not save your goals';
      setError(message);
      Alert.alert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Nutrition goals" />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        {loading ? (
          <ActivityIndicator color="#8CB5EC" className="mt-10" />
        ) : (
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            <Text className="text-[#91A5C0] mb-5">Set what you aim to eat each day. The diary shows how much is left.</Text>
            <Field label="Calories" value={calories} onChangeText={(t) => setCalories(digits(t))} placeholder="e.g. 2400" suffix="kcal" keyboard="number-pad" maxLength={5} />
            <Field label="Protein" value={protein} onChangeText={(t) => setProtein(digits(t))} placeholder="e.g. 160" suffix="g" keyboard="number-pad" maxLength={3} />
            <Field label="Carbs" optional value={carbs} onChangeText={(t) => setCarbs(digits(t))} placeholder="Leave empty to skip" suffix="g" keyboard="number-pad" maxLength={4} />
            <Field label="Fat" optional value={fat} onChangeText={(t) => setFat(digits(t))} placeholder="Leave empty to skip" suffix="g" keyboard="number-pad" maxLength={3} />
            {error ? <Text className="text-[#F2A0A0] mb-3">{error}</Text> : null}
            <View className="mt-2">
              <CustomButton title="Save goals" onPress={save} isLoading={saving} />
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}