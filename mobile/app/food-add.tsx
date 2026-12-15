import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomButton from '@/components/CustomButton';
import { StepperInput } from '@/components/StepperInput';
import { MealChips } from '@/components/nutrition/MealChips';
import { NutrientDetails, type NutrientRow } from '@/components/nutrition/NutrientDetails';
import { MEALS, MEAL_INFO, SOURCE_NAMES, dayLabel, fmtG, fmtKcal, localDay, parseNumber } from '@/lib/nutritionFormat';
import { FoodService } from '@/services/foodService';
import { NutritionService } from '@/services/nutritionService';
import { useFoodFlow } from '@/store/foodFlow';
import type { CustomItem, FoodDetail, LogFoodInput, Meal } from '@/services/types/nutrition';
import { ApiError } from '@/lib/api';

import { showAlert, showToast } from '@/components/ui/Dialog';
const round2 = (x: number) => Math.round(x * 100) / 100;

type Loaded = { kind: 'FOOD'; food: FoodDetail } | { kind: 'CUSTOM'; food: CustomItem };

export default function FoodAdd() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; id?: string; date?: string; meal?: string; grams?: string; servings?: string; portionLabel?: string }>();
  const id = String(params.id ?? '');
  const date = typeof params.date === 'string' && params.date ? params.date : localDay();

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [meal, setMeal] = useState<Meal>(MEALS.includes(params.meal as Meal) ? (params.meal as Meal) : 'BREAKFAST');
  const [unit, setUnit] = useState(-1); // -1 = grams, otherwise the index of a household serving size
  const [amount, setAmount] = useState('100');
  const [favorite, setFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (params.kind === 'CUSTOM') {
          const list = await FoodService.customList();
          const food = list.find((f) => f.id === id);
          if (!food) throw new Error('missing');
          if (cancelled) return;
          setLoaded({ kind: 'CUSTOM', food });
          setAmount(params.servings ?? '1');
        } else {
          const food = await FoodService.detail(id);
          if (cancelled) return;
          setLoaded({ kind: 'FOOD', food });
          // Start from what was used last time, else the first household serving, else 100 g
          const index = params.portionLabel ? food.portions.findIndex((p) => p.label === params.portionLabel) : -1;
          if (index >= 0) {
            setUnit(index);
            setAmount(params.servings ?? '1');
          } else if (params.grams) {
            setUnit(-1);
            setAmount(params.grams);
          } else if (food.portions.length > 0) {
            setUnit(0);
            setAmount('1');
          } else {
            setUnit(-1);
            setAmount('100');
          }
        }
        const favs = await NutritionService.favorites();
        if (!cancelled) setFavorite(favs.some((f) => f.id === id));
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, params.kind, params.grams, params.servings, params.portionLabel]);

  if (!loaded) {
    return (
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader title="Add food" />
        {failed ? <Text className="text-[#91A5C0] text-center mt-10">This food could not be loaded.</Text> : <ActivityIndicator color="#8CB5EC" className="mt-10" />}
      </SafeAreaView>
    );
  }

  const isCustom = loaded.kind === 'CUSTOM';
  const amt = parseNumber(amount);
  const portions = loaded.kind === 'FOOD' ? loaded.food.portions : [];
  const useGrams = !isCustom && unit === -1;
  const step = useGrams ? 10 : 0.5;
  const min = useGrams ? 1 : 0.5;

  // Totals for the chosen amount
  let grams: number | null = null;
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  if (amt !== null && amt > 0) {
    if (loaded.kind === 'FOOD') {
      grams = useGrams ? amt : amt * portions[unit].grams;
      const f = grams / 100;
      kcal = loaded.food.per100g.kcal * f;
      protein = loaded.food.per100g.protein * f;
      carbs = loaded.food.per100g.carbs * f;
      fat = loaded.food.per100g.fat * f;
    } else {
      const s = loaded.food.perServing;
      grams = loaded.food.servingGrams ? loaded.food.servingGrams * amt : null;
      kcal = s.kcal * amt;
      protein = s.protein * amt;
      carbs = s.carbs * amt;
      fat = s.fat * amt;
    }
  }

  // Fibre, sugar, sodium and so on for the chosen amount (null = not in our data)
  const scaleBy = (value: number | null, factor: number) => (value === null ? null : value * factor);
  let detailRows: NutrientRow[];
  if (loaded.kind === 'FOOD') {
    const f = grams !== null ? grams / 100 : 0;
    const per = loaded.food.per100g;
    detailRows = [
      { label: 'Fiber', value: scaleBy(per.fiber, f), unit: 'g' },
      { label: 'Sugar', value: scaleBy(per.sugar, f), unit: 'g' },
      { label: 'Saturated fat', value: scaleBy(per.satFat, f), unit: 'g' },
      { label: 'Sodium', value: scaleBy(per.sodiumMg, f), unit: 'mg' },
    ];
  } else {
    const f = amt !== null && amt > 0 ? amt : 0;
    const per = loaded.food.perServing;
    detailRows = [
      { label: 'Fiber', value: scaleBy(per.fiber, f), unit: 'g' },
      { label: 'Sugar', value: scaleBy(per.sugar, f), unit: 'g' },
      { label: 'Sodium', value: scaleBy(per.sodiumMg, f), unit: 'mg' },
    ];
  }

  const bump = (delta: number) => setAmount(String(Math.max(min, round2((amt ?? 0) + delta))));

  const chooseUnit = (next: number) => {
    if (next === unit) return;
    setAmount(next === -1 ? String(grams ? Math.max(1, Math.round(grams)) : 100) : '1');
    setUnit(next);
  };

  const toggleFavorite = async () => {
    const next = !favorite;
    setFavorite(next); // show it at once, undo if the server says no
    try {
      if (next) await NutritionService.addFavorite(isCustom ? { customFoodId: id } : { foodId: id });
      else await NutritionService.removeFavorite(id);
    } catch (e) {
      setFavorite(!next);
      showAlert('Error', e instanceof ApiError ? e.message : 'Could not update your favourites');
    }
  };

  const save = async () => {
    if (amt === null || amt <= 0) return setError('Enter an amount more than 0');
    const body: LogFoodInput = { date, meal };
    if (loaded.kind === 'CUSTOM') {
      body.customFoodId = id;
      body.servings = amt;
    } else {
      body.foodId = id;
      if (useGrams) body.grams = amt;
      else {
        body.portionLabel = portions[unit].label;
        body.servings = amt;
      }
    }
    setSaving(true);
    setError('');
    try {
      await NutritionService.logFood(body);
      useFoodFlow.getState().push(loaded.food.name);
      showToast(`Added ${loaded.food.name} to ${MEAL_INFO[meal].label.toLowerCase()}`);
      router.back();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not add that food';
      setError(message);
      showAlert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  const food = loaded.food;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader
        title="Add food"
        right={
          <TouchableOpacity onPress={toggleFavorite} activeOpacity={0.8} className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center">
            <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={20} color={favorite ? '#F2A0A0' : '#DCE6F4'} />
          </TouchableOpacity>
        }
      />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Text className="text-[#F1F5FB] text-xl font-bold">{food.name}</Text>
          <Text className="text-[#7186A1] mt-1 mb-5">
            {(loaded.kind === 'FOOD'
              ? [food.brand, loaded.food.isGeneric ? 'Basic food' : 'Packaged', SOURCE_NAMES[loaded.food.source]]
              : [food.brand, 'Your own food']
            )
              .filter(Boolean)
              .join(' · ')}
          </Text>

          <View className="bg-[#142238] border border-[#263B55] rounded-3xl p-4 mb-5">
            <View className="flex-row justify-between">
              {[
                { label: 'kcal', value: fmtKcal(kcal) },
                { label: 'protein', value: `${fmtG(protein)} g` },
                { label: 'carbs', value: `${fmtG(carbs)} g` },
                { label: 'fat', value: `${fmtG(fat)} g` },
              ].map((item) => (
                <View key={item.label} className="items-center flex-1">
                  <Text className="text-[#F1F5FB] text-lg font-extrabold">{item.value}</Text>
                  <Text className="text-[#7186A1] text-xs mt-0.5">{item.label}</Text>
                </View>
              ))}
            </View>
            {grams !== null && !useGrams ? <Text className="text-[#7186A1] text-xs text-center mt-3">About {fmtG(grams)} g</Text> : null}
          </View>

          <NutrientDetails rows={detailRows} />

          <Text className="text-[#DCE6F4] text-sm font-semibold mb-2">{isCustom ? `Servings of ${loaded.food.kind === 'CUSTOM' ? loaded.food.servingLabel : ''}` : 'Amount'}</Text>
          {!isCustom ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" className="mb-3" style={{ flexGrow: 0 }}>
              {[{ label: 'Grams', index: -1 }, ...portions.map((p, i) => ({ label: p.label, index: i }))].map((u) => {
                const selected = u.index === unit;
                return (
                  <TouchableOpacity
                    key={`${u.index}`}
                    onPress={() => chooseUnit(u.index)}
                    activeOpacity={0.8}
                    className={`px-4 py-2.5 rounded-full mr-2 border ${selected ? 'bg-[#719AD1] border-[#719AD1]' : 'bg-[#142238] border-[#263B55]'}`}
                  >
                    <Text className={`font-semibold ${selected ? 'text-[#0B1422]' : 'text-[#DCE6F4]'}`} numberOfLines={1}>
                      {u.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}
          <StepperInput
            value={amount}
            onChangeText={(t) => setAmount(t.replace(/[^0-9.,]/g, ''))}
            onMinus={() => bump(-step)}
            onPlus={() => bump(step)}
            decimal
            maxLength={7}
            height={56}
          />
          <Text className="text-[#7186A1] text-xs mt-2 mb-5">{useGrams ? 'grams' : isCustom ? 'servings' : `number of "${portions[unit]?.label}"`}</Text>

          <Text className="text-[#DCE6F4] text-sm font-semibold mb-2">Add to {MEAL_INFO[meal].label.toLowerCase()} · {dayLabel(date).toLowerCase()}</Text>
          <MealChips value={meal} onChange={setMeal} />

          {error ? <Text className="text-[#F2A0A0] my-3">{error}</Text> : null}
          <View className="mt-3">
            <CustomButton title="Add to diary" onPress={save} isLoading={saving} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}