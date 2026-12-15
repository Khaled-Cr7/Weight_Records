import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomButton from '@/components/CustomButton';
import { Field } from '@/components/nutrition/Field';
import { parseNumber } from '@/lib/nutritionFormat';
import { FoodService } from '@/services/foodService';
import type { CustomFoodInput } from '@/services/types/nutrition';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
// Create or edit a food only you can see (e.g. a home recipe or something missing from the database)
export default function CustomFoodScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; date?: string; meal?: string }>();
  const editId = typeof params.id === 'string' && params.id ? params.id : null;

  const [loading, setLoading] = useState(!!editId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [servingLabel, setServingLabel] = useState('');
  const [servingGrams, setServingGrams] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [fiber, setFiber] = useState('');
  const [sugar, setSugar] = useState('');
  const [sodium, setSodium] = useState('');

  useEffect(() => {
    if (!editId) return;
    FoodService.customList()
      .then((list) => {
        const food = list.find((f) => f.id === editId);
        if (!food) return setError('This food no longer exists');
        const text = (v: number | null) => (v === null ? '' : String(v));
        setName(food.name);
        setBrand(food.brand ?? '');
        setServingLabel(food.servingLabel);
        setServingGrams(text(food.servingGrams));
        setKcal(String(food.perServing.kcal));
        setProtein(String(food.perServing.protein));
        setCarbs(String(food.perServing.carbs));
        setFat(String(food.perServing.fat));
        setFiber(text(food.perServing.fiber));
        setSugar(text(food.perServing.sugar));
        setSodium(text(food.perServing.sodiumMg));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load this food'))
      .finally(() => setLoading(false));
  }, [editId]);

  const save = async () => {
    const calories = parseNumber(kcal);
    if (!name.trim()) return setError('Give it a name');
    if (calories === null) return setError('Enter the calories');
    const grams = parseNumber(servingGrams);
    const input: CustomFoodInput = {
      name: name.trim(),
      brand: brand.trim() || null,
      servingLabel: servingLabel.trim() || '1 serving',
      servingGrams: grams && grams > 0 ? grams : null,
      kcal: calories,
      protein: parseNumber(protein) ?? 0,
      carbs: parseNumber(carbs) ?? 0,
      fat: parseNumber(fat) ?? 0,
      fiber: parseNumber(fiber),
      sugar: parseNumber(sugar),
      sodiumMg: parseNumber(sodium),
    };
    setSaving(true);
    setError('');
    try {
      if (editId) {
        await FoodService.customUpdate(editId, input);
        router.back();
      } else {
        const created = await FoodService.customCreate(input);
        // Carry straight on to adding it to the diary
        router.replace({ pathname: '/food-add', params: { kind: 'CUSTOM', id: created.id, date: params.date ?? '', meal: params.meal ?? '' } } as any);
      }
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not save the food';
      setError(message);
      showAlert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    showAlert('Delete food', `Delete "${name}"? Entries already in your diary keep their values.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await FoodService.customRemove(editId as string);
            router.back();
          } catch (e) {
            showAlert('Error', e instanceof ApiError ? e.message : 'Could not delete the food');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title={editId ? 'Edit food' : 'Create a food'} />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        {loading ? (
          <ActivityIndicator color={C.accent} className="mt-10" />
        ) : (
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            <Text className="text-th-muted mb-5">Only you can see and use this food. Enter the nutrients for one serving.</Text>
            <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Mum's lentil soup" maxLength={120} />
            <Field label="Brand" optional value={brand} onChangeText={setBrand} maxLength={80} />
            <Field label="Serving name" optional value={servingLabel} onChangeText={setServingLabel} placeholder="1 serving" maxLength={60} />
            <Field label="Serving weight" optional value={servingGrams} onChangeText={setServingGrams} placeholder="e.g. 350" suffix="g" keyboard="decimal-pad" maxLength={6} />
            <Field label="Calories" value={kcal} onChangeText={setKcal} placeholder="0" suffix="kcal" keyboard="decimal-pad" maxLength={6} />
            <Field label="Protein" optional value={protein} onChangeText={setProtein} placeholder="0" suffix="g" keyboard="decimal-pad" maxLength={5} />
            <Field label="Carbs" optional value={carbs} onChangeText={setCarbs} placeholder="0" suffix="g" keyboard="decimal-pad" maxLength={5} />
            <Field label="Fat" optional value={fat} onChangeText={setFat} placeholder="0" suffix="g" keyboard="decimal-pad" maxLength={5} />
            <Field label="Fiber" optional value={fiber} onChangeText={setFiber} suffix="g" keyboard="decimal-pad" maxLength={5} />
            <Field label="Sugar" optional value={sugar} onChangeText={setSugar} suffix="g" keyboard="decimal-pad" maxLength={5} />
            <Field label="Sodium" optional value={sodium} onChangeText={setSodium} suffix="mg" keyboard="decimal-pad" maxLength={7} />
            {error ? <Text className="text-th-red mb-3">{error}</Text> : null}
            <CustomButton title={editId ? 'Save changes' : 'Save and continue'} onPress={save} isLoading={saving} />
            {editId ? (
              <TouchableOpacity onPress={remove} activeOpacity={0.8} className="mt-3 h-14 rounded-2xl bg-th-redbg2 items-center justify-center">
                <Text className="text-th-red font-bold text-base">Delete food</Text>
              </TouchableOpacity>
            ) : null}
            <View className="h-4" />
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}