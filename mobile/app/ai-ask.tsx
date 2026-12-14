import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { MACRO_COLORS, MEALS, MEAL_INFO, dayLabel, fmtG, fmtKcal, localDay } from '@/lib/nutritionFormat';
import { AiService } from '@/services/aiService';
import { NutritionService } from '@/services/nutritionService';
import { ApiError } from '@/lib/api';
import type { AiAnswer, AiLogBody, AiNutrients, AiSuggestion, Meal } from '@/services/types/nutrition';

const EXAMPLES = ['How much protein do I have left?', 'What should I have for dinner?', 'Suggest a high protein snack', 'How many calories are in 2 eggs and a cup of rice?', 'Can I eat a slice of pizza?'];

type Message = { id: string; from: 'me' | 'ai'; text: string; answer?: AiAnswer; error?: boolean };

// Which meal fits the time of day, used when the question does not name one
const mealNow = (): Meal => {
  const h = new Date().getHours();
  return h < 11 ? 'BREAKFAST' : h < 15 ? 'LUNCH' : h < 21 ? 'DINNER' : 'SNACKS';
};

function Macros({ n }: { n: AiNutrients }) {
  return (
    <Text className="text-[#91A5C0] text-xs mt-0.5">
      <Text style={{ color: MACRO_COLORS.kcal }}>{fmtKcal(n.kcal)} kcal</Text> · <Text style={{ color: MACRO_COLORS.protein }}>{fmtG(n.protein)} g protein</Text> ·{' '}
      <Text style={{ color: MACRO_COLORS.carbs }}>{fmtG(n.carbs)} g carbs</Text> · <Text style={{ color: MACRO_COLORS.fat }}>{fmtG(n.fat)} g fat</Text>
    </Text>
  );
}

export default function AiAsk() {
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' && params.date ? params.date : localDay();
  const defaultMeal: Meal = MEALS.includes(params.meal as Meal) ? (params.meal as Meal) : mealNow();

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [added, setAdded] = useState<Record<string, string>>({}); // card key -> what happened
  const [adding, setAdding] = useState<string | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [messages, thinking]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (q.length < 2 || thinking) return;
    setInput('');
    setThinking(true);
    const id = String(Date.now());
    setMessages((prev) => [...prev, { id: `${id}q`, from: 'me', text: q }]);
    try {
      const answer = await AiService.ask(q, date, defaultMeal);
      setMessages((prev) => [...prev, { id: `${id}a`, from: 'ai', text: answer.text, answer }]);
    } catch (e) {
      setMessages((prev) => [...prev, { id: `${id}a`, from: 'ai', text: e instanceof ApiError ? e.message : 'Something went wrong. Try again.', error: true }]);
    } finally {
      setThinking(false);
    }
  };

  // Adds foods to the diary exactly like the confirm screen does
  const addAll = async (key: string, meal: Meal, bodies: AiLogBody[]) => {
    if (adding || bodies.length === 0) return;
    setAdding(key);
    let ok = 0;
    for (const body of bodies) {
      try {
        await NutritionService.logFood({ date, meal, ...body });
        ok++;
      } catch {
        // counted below
      }
    }
    setAdding(null);
    const label = MEAL_INFO[meal].label;
    setAdded((prev) => ({ ...prev, [key]: ok === bodies.length ? `Added to ${label}` : ok === 0 ? 'Could not add. Try again.' : `Added ${ok} of ${bodies.length} to ${label}` }));
    if (ok === 0) setTimeout(() => setAdded((prev) => { const { [key]: _gone, ...rest } = prev; return rest; }), 2500);
  };

  const AddButton = ({ id, meal, bodies, label }: { id: string; meal: Meal; bodies: AiLogBody[]; label: string }) =>
    added[id] && !added[id].startsWith('Could not') ? (
      <View className="flex-row items-center mt-2">
        <Ionicons name="checkmark-circle" size={16} color={MACRO_COLORS.protein} />
        <Text className="text-[#5BD6A0] text-xs font-semibold ml-1.5">{added[id]}</Text>
      </View>
    ) : (
      <View>
        <TouchableOpacity onPress={() => addAll(id, meal, bodies)} activeOpacity={0.85} disabled={adding !== null} className="self-start flex-row items-center bg-[#719AD1] rounded-full px-4 py-2 mt-2" style={{ opacity: adding !== null ? 0.6 : 1 }}>
          {adding === id ? <ActivityIndicator size="small" color="#0B1422" /> : <Ionicons name="add" size={16} color="#0B1422" />}
          <Text className="text-[#0B1422] font-bold text-xs ml-1">{label}</Text>
        </TouchableOpacity>
        {added[id] ? <Text className="text-[#F2A0A0] text-xs mt-1">{added[id]}</Text> : null}
      </View>
    );

  const renderSuggestion = (s: AiSuggestion, k: string) => (
    <View key={k} className="bg-[#0F1B2E] border border-[#263B55] rounded-xl px-3 py-3 mt-2">
      <View className="flex-row items-center">
        {s.kind === 'usual' ? <Ionicons name="heart" size={13} color="#E8B86B" /> : null}
        <Text className={`text-[#F1F5FB] font-bold flex-1 ${s.kind === 'usual' ? 'ml-1.5' : ''}`}>{s.title}</Text>
      </View>
      <Macros n={s.nutrients} />
      {s.items.map((it, i) => (
        <Text key={i} className="text-[#DCE6F4] text-xs mt-1.5">
          {it.name} · {it.amountText}
        </Text>
      ))}
      <Text className="text-[#7186A1] text-xs mt-1.5">{s.why.join(' · ')}</Text>
      <AddButton id={k} meal={s.meal} bodies={s.items.map((it) => it.log)} label={`Add to ${MEAL_INFO[s.meal].label}`} />
    </View>
  );

  const renderAnswer = (m: Message, isLast: boolean) => {
    const a = m.answer;
    const foods = a?.foods?.filter((f) => f.matched && f.log) ?? [];
    const meal = a?.meal ?? defaultMeal;
    // A bubble that shrinks to its text measures wrapped rows wrongly on Android, so the next row's name overlaps them
    const wide = !!a?.rows?.some((r) => r.value);
    return (
      <View key={m.id} className={`self-start ${wide ? 'w-[94%]' : 'max-w-[94%]'} bg-[#142238] border border-[#263B55] rounded-2xl rounded-tl-md px-4 py-3 mb-3`}>
        <Text className={`text-base ${m.error ? 'text-[#F2A0A0]' : 'text-[#F1F5FB]'}`}>{m.text}</Text>
        {a?.rows?.map((r, i) =>
          r.value ? (
            <View key={i} className="flex-row items-start justify-between mt-2.5">
              <View className="flex-1 pr-3">
                <Text className="text-[#DCE6F4] text-sm">{r.label}</Text>
                {r.sub ? <Text className="text-[#7186A1] text-xs mt-0.5">{r.sub}</Text> : null}
              </View>
              <Text className="text-[#8CB5EC] font-bold text-sm">{r.value}</Text>
            </View>
          ) : (
            <TouchableOpacity key={i} onPress={() => ask(r.label)} activeOpacity={0.8} className="bg-[#0F1B2E] border border-[#263B55] rounded-xl px-3 py-2.5 mt-2">
              <Text className="text-[#DCE6F4] text-sm">{r.label}</Text>
            </TouchableOpacity>
          ),
        )}
        {a?.suggestions?.map((s, i) => renderSuggestion(s, `${m.id}s${i}`))}
        {foods.length > 0 ? <AddButton id={`${m.id}f`} meal={meal} bodies={foods.map((f) => f.log as AiLogBody)} label={`Add to ${MEAL_INFO[meal].label}`} /> : null}
        {a?.note ? <Text className="text-[#E8B86B] text-xs mt-2.5">{a.note}</Text> : null}
        {a && isLast && a.follow.length > 0 ? (
          <View className="flex-row flex-wrap mt-3">
            {a.follow.map((f) => (
              <TouchableOpacity key={f} onPress={() => ask(f)} activeOpacity={0.8} className="border border-[#344C66] rounded-full px-3 py-1.5 mr-2 mb-1.5">
                <Text className="text-[#8CB5EC] text-xs">{f}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {a ? <Text className="text-[#566B87] text-[10px] mt-2">{a.via === 'model' ? 'Question read by the AI model' : 'Question read by the quick rules'}</Text> : null}
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Ask" />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView ref={scroll} className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
          {messages.length === 0 ? (
            <View>
              <Text className="text-[#91A5C0] mb-4">
                Ask about {dayLabel(date).toLowerCase()}: what you ate, what is left, what a food contains, or what to eat next. Answers come from your diary and the food database only.
              </Text>
              {EXAMPLES.map((e) => (
                <TouchableOpacity key={e} onPress={() => ask(e)} activeOpacity={0.8} className="bg-[#142238] border border-[#263B55] rounded-2xl px-4 py-3 mb-2">
                  <Text className="text-[#DCE6F4]">{e}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            messages.map((m, i) =>
              m.from === 'me' ? (
                <View key={m.id} className="self-end max-w-[85%] bg-[#719AD1] rounded-2xl rounded-tr-md px-4 py-2.5 mb-3">
                  <Text className="text-[#0B1422] text-base">{m.text}</Text>
                </View>
              ) : (
                renderAnswer(m, i === messages.length - 1)
              ),
            )
          )}
          {thinking ? (
            <View className="self-start flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 py-3 mb-3">
              <ActivityIndicator size="small" color="#8CB5EC" />
              <Text className="text-[#91A5C0] ml-3">Thinking…</Text>
            </View>
          ) : null}
        </ScrollView>

        <View className="flex-row items-end px-4 pb-3 pt-2 border-t border-[#1B2D45]">
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask about your food…"
            placeholderTextColor="#7186A1"
            selectionColor="#719AD1"
            maxLength={300}
            multiline
            returnKeyType="send"
            onSubmitEditing={() => ask(input)}
            blurOnSubmit
            className="flex-1 bg-[#142238] border border-[#263B55] rounded-2xl px-4 py-2.5 text-[#F1F5FB] text-base"
            style={{ maxHeight: 110 }}
          />
          <TouchableOpacity
            onPress={() => ask(input)}
            disabled={thinking || input.trim().length < 2}
            activeOpacity={0.85}
            className="w-11 h-11 rounded-full bg-[#719AD1] items-center justify-center ml-2"
            style={{ opacity: thinking || input.trim().length < 2 ? 0.5 : 1 }}
          >
            <Ionicons name="arrow-up" size={20} color="#0B1422" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}