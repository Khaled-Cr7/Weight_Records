import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomButton from '@/components/CustomButton';
import { StepperInput } from '@/components/StepperInput';
import { Field } from '@/components/nutrition/Field';
import { MealChips } from '@/components/nutrition/MealChips';
import { NutrientDetails } from '@/components/nutrition/NutrientDetails';
import { fmtG, fmtKcal, parseNumber } from '@/lib/nutritionFormat';
import { NutritionService } from '@/services/nutritionService';
import type { DiaryEntry, EntryUpdate, Meal } from '@/services/types/nutrition';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
const round2 = (x: number) => Math.round(x * 100) / 100;

export default function DiaryEntryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; date?: string }>();
  const id = String(params.id ?? '');
  const date = String(params.date ?? '');

  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [meal, setMeal] = useState<Meal>('BREAKFAST');
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    NutritionService.day(date)
      .then((day) => {
        const found = day.meals.flatMap((m) => m.entries).find((e) => e.id === id) ?? null;
        if (!found) return setState('missing');
        setEntry(found);
        setMeal(found.meal);
        setAmount(String(found.servings ?? found.grams ?? ''));
        setName(found.name);
        setKcal(String(found.kcal));
        setProtein(String(found.protein));
        setCarbs(String(found.carbs));
        setFat(String(found.fat));
        setState('ready');
      })
      .catch(() => setState('missing'));
  }, [date, id]);

  if (state !== 'ready' || !entry) {
    return (
      <SafeAreaView className="flex-1 bg-th-bg">
        <ScreenHeader title="Entry" />
        {state === 'loading' ? <ActivityIndicator color={C.accent} className="mt-10" /> : <Text className="text-th-muted text-center mt-10">This entry no longer exists.</Text>}
      </SafeAreaView>
    );
  }

  // Entries logged with an amount are edited by that amount; typed-in entries by their numbers
  const byServings = entry.servings !== null;
  const byAmount = entry.servings !== null || entry.grams !== null;
  const oldAmount = entry.servings ?? entry.grams ?? 0;
  const step = byServings ? 0.5 : 10;
  const min = byServings ? 0.5 : 1;
  const newAmount = parseNumber(amount);
  const ratio = byAmount && newAmount !== null && oldAmount > 0 ? newAmount / oldAmount : 1;

  const bump = (delta: number) => {
    const current = newAmount ?? oldAmount;
    setAmount(String(Math.max(min, round2(current + delta))));
  };

  const preview = byAmount
    ? { kcal: entry.kcal * ratio, protein: entry.protein * ratio, carbs: entry.carbs * ratio, fat: entry.fat * ratio }
    : { kcal: parseNumber(kcal) ?? 0, protein: parseNumber(protein) ?? 0, carbs: parseNumber(carbs) ?? 0, fat: parseNumber(fat) ?? 0 };

  const sourceText = entry.kind === 'FOOD' ? 'Food database' : entry.kind === 'CUSTOM' ? 'Your own food' : 'Typed in';

  const save = async () => {
    const update: EntryUpdate = {};
    if (meal !== entry.meal) update.meal = meal;
    if (byAmount) {
      if (newAmount === null || newAmount <= 0) return setError('Enter an amount more than 0');
      if (newAmount !== oldAmount) {
        if (byServings) update.servings = newAmount;
        else update.grams = newAmount;
      }
    } else {
      const calories = parseNumber(kcal);
      if (!name.trim()) return setError('Give it a name');
      if (calories === null) return setError('Enter the calories');
      update.name = name.trim();
      update.kcal = calories;
      update.protein = parseNumber(protein) ?? 0;
      update.carbs = parseNumber(carbs) ?? 0;
      update.fat = parseNumber(fat) ?? 0;
    }
    setSaving(true);
    setError('');
    try {
      if (Object.keys(update).length > 0) await NutritionService.update(entry.id, update);
      router.back();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not save the entry';
      setError(message);
      showAlert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    showAlert('Delete entry', `Remove "${entry.name}" from your diary?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await NutritionService.remove(entry.id);
            router.back();
          } catch (e) {
            showAlert('Error', e instanceof ApiError ? e.message : 'Could not delete the entry');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title="Edit entry" />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Text className="text-th-text text-xl font-bold">{entry.name}</Text>
          <Text className="text-th-dim mt-1 mb-5">{[entry.brand, sourceText].filter(Boolean).join(' · ')}</Text>

          <View className="bg-th-card border border-th-line rounded-3xl p-4 mb-5">
            <View className="flex-row justify-between">
              {[
                { label: 'kcal', value: fmtKcal(preview.kcal) },
                { label: 'protein', value: `${fmtG(preview.protein)} g` },
                { label: 'carbs', value: `${fmtG(preview.carbs)} g` },
                { label: 'fat', value: `${fmtG(preview.fat)} g` },
              ].map((item) => (
                <View key={item.label} className="items-center flex-1">
                  <Text className="text-th-text text-lg font-extrabold">{item.value}</Text>
                  <Text className="text-th-dim text-xs mt-0.5">{item.label}</Text>
                </View>
              ))}
            </View>
          </View>

          <NutrientDetails
            rows={[
              { label: 'Fiber', value: entry.fiber === null ? null : entry.fiber * ratio, unit: 'g' },
              { label: 'Sugar', value: entry.sugar === null ? null : entry.sugar * ratio, unit: 'g' },
              { label: 'Sodium', value: entry.sodiumMg === null ? null : entry.sodiumMg * ratio, unit: 'mg' },
            ]}
          />

          <Text className="text-th-text2 text-sm font-semibold mb-2">Meal</Text>
          <MealChips value={meal} onChange={setMeal} />

          {byAmount ? (
            <View className="mt-3 mb-4">
              <Text className="text-th-text2 text-sm font-semibold mb-2">{byServings ? `Servings${entry.portionLabel ? ` of ${entry.portionLabel}` : ''}` : 'Amount (grams)'}</Text>
              <StepperInput
                value={amount}
                onChangeText={(t) => setAmount(t.replace(/[^0-9.,]/g, ''))}
                onMinus={() => bump(-step)}
                onPlus={() => bump(step)}
                decimal
                maxLength={7}
                height={56}
              />
              {entry.grams !== null && byServings ? <Text className="text-th-dim text-xs mt-2">About {fmtG(entry.grams * ratio)} g in total</Text> : null}
            </View>
          ) : (
            <View className="mt-3">
              <Field label="Name" value={name} onChangeText={setName} maxLength={120} />
              <Field label="Calories" value={kcal} onChangeText={setKcal} suffix="kcal" keyboard="decimal-pad" maxLength={6} />
              <Field label="Protein" value={protein} onChangeText={setProtein} suffix="g" keyboard="decimal-pad" maxLength={5} />
              <Field label="Carbs" value={carbs} onChangeText={setCarbs} suffix="g" keyboard="decimal-pad" maxLength={5} />
              <Field label="Fat" value={fat} onChangeText={setFat} suffix="g" keyboard="decimal-pad" maxLength={5} />
            </View>
          )}

          {error ? <Text className="text-th-red mb-3">{error}</Text> : null}
          <CustomButton title="Save" onPress={save} isLoading={saving} />
          <TouchableOpacity onPress={remove} activeOpacity={0.8} className="mt-3 h-14 rounded-2xl bg-th-redbg2 items-center justify-center">
            <Text className="text-th-red font-bold text-base">Delete entry</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}