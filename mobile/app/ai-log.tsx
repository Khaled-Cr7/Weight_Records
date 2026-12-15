import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { IconBubble } from '@/components/ui/Design';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import CustomButton from '@/components/CustomButton';
import { MealChips } from '@/components/nutrition/MealChips';
import { ChangeFoodSheet } from '@/components/nutrition/ChangeFoodSheet';
import { MACRO_COLORS, MEALS, dayLabel, fmtG, fmtKcal, localDay, parseNumber } from '@/lib/nutritionFormat';
import { AiService } from '@/services/aiService';
import { NutritionService } from '@/services/nutritionService';
import { ApiError } from '@/lib/api';
import type { AiAmount, AiItem, AiLogBody, AiNutrients, AnyFood, Meal } from '@/services/types/nutrition';

import { showAlert } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
const EXAMPLES = ['3 eggs and a cup of rice for breakfast', '200g chicken breast, 1 banana, a glass of milk'];

const REASONS: Record<string, string> = {
  history: 'Your usual',
  staple: 'Assumed the usual kind',
  custom: 'From your foods',
  match: 'Best match',
};

type Row = {
  id: string;
  item: AiItem;
  food: AnyFood | null;
  amount: AiAmount | null;
  log: AiLogBody | null;
  input: string; // grams for a database food, servings for your own food
  touched: boolean; // the person typed a new amount
  reason: AiItem['reason'];
  fit: AiItem['fit']; // what the AI model said about the food it picked (cleared when the person changes it)
};

const amountText = (food: AnyFood | null, amount: AiAmount | null): string => {
  if (!food || !amount) return '';
  const n = food.kind === 'FOOD' ? amount.grams : amount.servings ?? 1;
  return String(Math.round(n * 100) / 100);
};

function nutrientsOf(row: Row): AiNutrients | null {
  const value = parseNumber(row.input);
  if (!row.food || value === null || value <= 0) return null;
  if (row.food.kind === 'FOOD') {
    const f = value / 100;
    const p = row.food.per100g;
    return { kcal: p.kcal * f, protein: p.protein * f, carbs: p.carbs * f, fat: p.fat * f };
  }
  const p = row.food.perServing;
  return { kcal: p.kcal * value, protein: p.protein * value, carbs: p.carbs * value, fat: p.fat * value };
}

function logBodyOf(row: Row): AiLogBody | null {
  const value = parseNumber(row.input);
  if (!row.food || value === null || value <= 0) return null;
  if (!row.touched && row.log) return row.log; // exactly what was read, including the food's own measure
  return row.food.kind === 'FOOD' ? { foodId: row.food.id, grams: value } : { customFoodId: row.food.id, servings: value };
}

export default function AiLog() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' && params.date ? params.date : localDay();
  const [meal, setMeal] = useState<Meal>(MEALS.includes(params.meal as Meal) ? (params.meal as Meal) : 'BREAKFAST');

  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null); // null = still typing
  const [parser, setParser] = useState<'rules' | 'model'>('rules');
  const [checked, setChecked] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [changing, setChanging] = useState<string | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);

  // The "add more" box on the results screen: its foods are added below the ones already read
  const [more, setMore] = useState('');

  const read = async (append = false) => {
    const input = (append ? more : text).trim();
    if (input.length < 2) return setError(append ? 'Type the foods to add first' : 'Type what you ate first');
    Keyboard.dismiss();
    setReading(true);
    setError('');
    try {
      const result = await AiService.parse(input);
      if (result.items.length === 0) {
        setError("I couldn't find any foods in that. Try something like “2 eggs and a cup of rice”.");
        return;
      }
      // Only the first sentence picks the meal, so adding more never moves the foods already read
      if (result.meal && !append) setMeal(result.meal);
      if (result.parser === 'model' || !append) setParser(result.parser ?? 'rules');
      if (result.checked || !append) setChecked(!!result.checked);
      const stamp = Date.now();
      const fresh: Row[] = result.items.map((item, i) => ({
        id: `${stamp}-${i}`,
        item,
        food: item.food,
        amount: item.amount,
        log: item.log,
        input: amountText(item.food, item.amount),
        touched: false,
        reason: item.reason,
        fit: item.fit ?? null,
      }));
      setRows((prev) => (append && prev ? [...prev, ...fresh] : fresh));
      if (append) setMore('');
      if (result.truncated) showAlert('Long list', 'Only the first 15 foods were read. Add the rest in a second go.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not read that. Check your connection and try again.');
    } finally {
      setReading(false);
    }
  };

  const update = (id: string, patch: Partial<Row>) => setRows((prev) => (prev ? prev.map((r) => (r.id === id ? { ...r, ...patch } : r)) : prev));
  const remove = (id: string) =>
    setRows((prev) => {
      const next = prev ? prev.filter((r) => r.id !== id) : prev;
      return next && next.length === 0 ? null : next;
    });

  const pick = async (food: AnyFood) => {
    const id = changing;
    const row = rows?.find((r) => r.id === id);
    setChanging(null);
    if (!id || !row) return;
    setResolving(id);
    try {
      const r = await AiService.resolve({
        foodId: food.kind === 'FOOD' ? food.id : undefined,
        customFoodId: food.kind === 'CUSTOM' ? food.id : undefined,
        quantity: row.item.quantity,
        unit: row.item.unit,
        phrase: row.item.phrase,
      });
      update(id, { food: r.food, amount: r.amount, log: r.log, input: amountText(r.food, r.amount), touched: false, reason: null, fit: null });
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Could not load that food');
    } finally {
      setResolving(null);
    }
  };

  const ready = useMemo(() => (rows ?? []).filter((r) => r.food), [rows]);
  const invalid = ready.some((r) => logBodyOf(r) === null);
  const skipped = (rows?.length ?? 0) - ready.length;
  const totals = useMemo(() => {
    const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    for (const r of ready) {
      const n = nutrientsOf(r);
      if (n) {
        t.kcal += n.kcal;
        t.protein += n.protein;
        t.carbs += n.carbs;
        t.fat += n.fat;
      }
    }
    return t;
  }, [ready]);

  const save = async () => {
    if (!rows || invalid || ready.length === 0) return;
    setSaving(true);
    setError('');
    const failed = new Set<string>();
    for (const row of ready) {
      const body = logBodyOf(row);
      if (!body) continue;
      try {
        await NutritionService.logFood({ date, meal, ...body });
      } catch {
        failed.add(row.id);
      }
    }
    // Remember what each phrase meant, so next time it is the default (best effort)
    const choices = ready
      .filter((r) => !failed.has(r.id) && r.food)
      .map((r) => ({ key: r.item.key, foodId: r.food?.kind === 'FOOD' ? r.food.id : undefined, customFoodId: r.food?.kind === 'CUSTOM' ? r.food.id : undefined }));
    if (choices.length > 0) AiService.saveChoices(choices).catch(() => undefined);
    setSaving(false);
    if (failed.size === 0) {
      router.dismissTo('/(tabs)/nutrition' as any);
      return;
    }
    setRows((prev) => (prev ? prev.filter((r) => failed.has(r.id) || !r.food) : prev));
    setError(`${failed.size} ${failed.size === 1 ? 'food' : 'foods'} could not be added. They are still here, try again.`);
  };

  const changingRow = rows?.find((r) => r.id === changing) ?? null;

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title="Log by text" onBack={rows ? () => setRows(null) : undefined} />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        {rows === null ? (
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
            <Text className="text-th-muted mb-4">Adding to {dayLabel(date).toLowerCase()}. Say it the way you would to a friend. You can check every food before it is saved.</Text>
            <MealChips value={meal} onChange={setMeal} />
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="e.g. 3 eggs and a cup of rice"
              placeholderTextColor={C.dim}
              selectionColor={C.primary}
              multiline
              maxLength={500}
              textAlignVertical="top"
              className="bg-th-card border border-th-line rounded-2xl px-4 py-3 text-th-text text-base mt-2"
              style={{ minHeight: 110 }}
            />
            <View className="flex-row items-center mt-2 mb-4">
              <Ionicons name="mic-outline" size={16} color={C.dim} />
              <Text className="text-th-dim text-xs ml-1.5 flex-1">Tip: tap the microphone on your keyboard to speak.</Text>
            </View>
            {error ? <Text className="text-th-red mb-3">{error}</Text> : null}
            <CustomButton title="Read it" onPress={() => read()} isLoading={reading} />
            {reading ? <Text className="text-th-dim text-xs text-center mt-2">The AI is reading what you wrote and checking each food. This can take up to a minute.</Text> : null}
            <Text className="text-th-muted text-xs font-bold tracking-widest mt-8 mb-2">TRY</Text>
            {EXAMPLES.map((example) => (
              <TouchableOpacity key={example} onPress={() => setText(example)} activeOpacity={0.8} className="flex-row items-center bg-th-card border border-th-line rounded-2xl px-3 py-3 mb-2">
                <IconBubble icon="sparkles" size={30} />
                <Text className="text-th-text2 flex-1 ml-3">{example}</Text>
                <Ionicons name="arrow-up-outline" size={16} color={C.dim} style={{ transform: [{ rotate: '-45deg' }] }} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : (
          <>
            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
              <MealChips value={meal} onChange={setMeal} />
              <Text className="text-th-muted mb-1 mt-1">Check each food and amount, then add them to {dayLabel(date).toLowerCase()}.</Text>
              <View className="flex-row items-center mb-3">
                <Ionicons name={parser === 'model' ? 'sparkles' : 'text-outline'} size={13} color={C.dim} />
                <Text className="text-th-dim text-xs ml-1.5">{checked ? 'Read and checked by the AI model' : parser === 'model' ? 'Read by the AI model' : 'Read by the quick rules'}</Text>
              </View>
              {error ? <Text className="text-th-red mb-3">{error}</Text> : null}

              {rows.map((row) => {
                const n = nutrientsOf(row);
                const value = parseNumber(row.input);
                const bad = !!row.food && (value === null || value <= 0);
                if (!row.food) {
                  return (
                    <View key={row.id} className="bg-th-card border border-th-amber rounded-2xl p-4 mb-3">
                      <View className="flex-row items-start">
                        <Text className="text-th-muted flex-1">You said: “{row.item.raw}”</Text>
                        <TouchableOpacity onPress={() => remove(row.id)} hitSlop={10}>
                          <Ionicons name="close" size={20} color={C.muted} />
                        </TouchableOpacity>
                      </View>
                      <Text className="text-th-amber font-semibold mt-2">No match found for “{row.item.phrase}”</Text>
                      {row.fit === 'none' && row.item.alternatives.length > 0 ? <Text className="text-th-muted text-xs mt-1">The AI checked the closest foods and none of them was right. Search, or pick one of the suggestions.</Text> : null}
                      <TouchableOpacity onPress={() => setChanging(row.id)} activeOpacity={0.85} className="self-start flex-row items-center bg-th-primary rounded-full px-4 py-2.5 mt-3">
                        <Ionicons name="search" size={16} color={C.ink} />
                        <Text className="text-th-ink font-bold ml-1.5">Search for it</Text>
                      </TouchableOpacity>
                    </View>
                  );
                }
                const estimated = row.amount?.estimated && !row.touched;
                return (
                  <View key={row.id} className={`bg-th-card border rounded-2xl p-4 mb-3 ${estimated || row.item.needsCheck ? 'border-th-amber' : 'border-th-line'}`}>
                    <View className="flex-row items-start">
                      <Text className="text-th-muted flex-1 text-xs">You said: “{row.item.raw}”</Text>
                      <TouchableOpacity onPress={() => remove(row.id)} hitSlop={10}>
                        <Ionicons name="close" size={20} color={C.muted} />
                      </TouchableOpacity>
                    </View>
                    <Text className="text-th-text font-bold text-base mt-1">{row.food.name}</Text>
                    {row.food.brand ? <Text className="text-th-accent text-xs mt-0.5">{row.food.brand}</Text> : null}
                    <View className="flex-row flex-wrap mt-1.5">
                      {row.fit === 'close' ? (
                        <View className="bg-th-amberbg border border-th-amber rounded-full px-2.5 py-1 mr-2 mb-1">
                          <Text className="text-th-amber text-xs font-semibold">Closest match</Text>
                        </View>
                      ) : row.reason ? (
                        <View className="bg-th-card2 rounded-full px-2.5 py-1 mr-2 mb-1">
                          <Text className="text-th-accent text-xs font-semibold">{row.fit === 'same' && (row.reason === 'match' || row.reason === 'staple') ? 'Checked by AI' : REASONS[row.reason]}</Text>
                        </View>
                      ) : null}
                      {estimated ? (
                        <View className="bg-th-amberbg border border-th-amber rounded-full px-2.5 py-1 mr-2 mb-1">
                          <Text className="text-th-amber text-xs font-semibold">≈ estimate, please check</Text>
                        </View>
                      ) : null}
                    </View>

                    <View className="flex-row items-center mt-2">
                      <Text className="text-th-muted mr-3">Amount</Text>
                      <TextInput
                        value={row.input}
                        onChangeText={(v) => update(row.id, { input: v, touched: true })}
                        keyboardType="decimal-pad"
                        maxLength={7}
                        selectTextOnFocus
                        className={`bg-th-bg border rounded-xl px-3 h-11 min-w-[86px] text-th-text text-base text-center ${bad ? 'border-th-red' : 'border-th-line2'}`}
                      />
                      <Text className="text-th-text2 ml-2 font-semibold">{row.food.kind === 'FOOD' ? 'g' : row.food.servingLabel}</Text>
                    </View>
                    {estimated && row.amount?.note ? <Text className="text-th-amber text-xs mt-2">{row.amount.note}</Text> : null}
                    {row.item.warning ? <Text className="text-th-red text-xs mt-2">{row.item.warning}</Text> : null}
                    {row.fit === 'close' ? <Text className="text-th-amber text-xs mt-2">There was no exact match for “{row.item.phrase}”, so this is the closest food. Check it or tap Change food.</Text> : null}
                    {row.item.needsCheck && !estimated && row.reason === 'match' && !row.fit ? <Text className="text-th-amber text-xs mt-2">Only part of what you typed matched, so please check this food.</Text> : null}

                    {n ? (
                      <Text className="text-th-text2 mt-3">
                        <Text className="font-bold">{fmtKcal(n.kcal)} kcal</Text>
                        <Text style={{ color: MACRO_COLORS.protein }}>  P {fmtG(n.protein)}</Text>
                        <Text style={{ color: MACRO_COLORS.carbs }}>  C {fmtG(n.carbs)}</Text>
                        <Text style={{ color: MACRO_COLORS.fat }}>  F {fmtG(n.fat)}</Text>
                      </Text>
                    ) : (
                      <Text className="text-th-red mt-3 text-sm">Enter an amount above zero</Text>
                    )}

                    <TouchableOpacity onPress={() => setChanging(row.id)} disabled={resolving === row.id} activeOpacity={0.8} className="self-start flex-row items-center mt-3 bg-th-card2 border border-th-line2 rounded-full px-4 py-2">
                      {resolving === row.id ? <ActivityIndicator color={C.accent} size="small" /> : <Ionicons name="swap-horizontal" size={16} color={C.accent} />}
                      <Text className="text-th-text2 font-semibold ml-1.5">Change food</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {skipped > 0 ? <Text className="text-th-amber text-center text-sm">{skipped} without a food will be skipped.</Text> : null}

              {/* Add more foods to this list without losing the ones above */}
              <Text className="text-th-muted text-xs font-bold tracking-widest mt-3 mb-2">ADD MORE</Text>
              <View className="flex-row items-end bg-th-card border border-th-line rounded-2xl pl-4 pr-2 py-2">
                <TextInput
                  value={more}
                  onChangeText={setMore}
                  placeholder="e.g. and a glass of orange juice"
                  placeholderTextColor={C.dim}
                  selectionColor={C.primary}
                  multiline
                  maxLength={500}
                  className="flex-1 text-th-text text-base py-1.5"
                  style={{ maxHeight: 100 }}
                />
                <TouchableOpacity
                  onPress={() => read(true)}
                  disabled={reading || more.trim().length < 2}
                  activeOpacity={0.85}
                  className={`w-10 h-10 rounded-full items-center justify-center ml-2 bg-th-primary ${reading || more.trim().length < 2 ? 'opacity-40' : ''}`}
                >
                  {reading ? <ActivityIndicator color={C.ink} size="small" /> : <Ionicons name="arrow-up" size={20} color={C.ink} />}
                </TouchableOpacity>
              </View>
            </ScrollView>

            <View className="bg-th-card border-t border-th-line px-5 pt-3 pb-4">
              <View className="flex-row items-center mb-3">
                <Text className="text-th-text font-bold flex-1">
                  {fmtKcal(totals.kcal)} kcal
                  <Text className="text-th-muted font-normal">  ·  P {fmtG(totals.protein)}  C {fmtG(totals.carbs)}  F {fmtG(totals.fat)}</Text>
                </Text>
              </View>
              <CustomButton title={ready.length === 1 ? 'Add 1 food' : `Add ${ready.length} foods`} onPress={save} isLoading={saving} style={invalid || ready.length === 0 ? 'opacity-40' : undefined} />
            </View>
          </>
        )}
      </KeyboardAvoidingView>

      <ChangeFoodSheet
        visible={changing !== null}
        title={changingRow?.food ? `Change “${changingRow.item.phrase}”` : `Find “${changingRow?.item.phrase ?? ''}”`}
        alternatives={(changingRow?.item.alternatives ?? []).filter((a) => a.id !== changingRow?.food?.id)}
        initialQuery={changingRow && !changingRow.food && changingRow.item.alternatives.length === 0 ? changingRow.item.phrase : ''}
        onPick={pick}
        onClose={() => setChanging(null)}
      />
    </SafeAreaView>
  );
}