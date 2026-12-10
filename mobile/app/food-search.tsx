import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { FoodRow } from '@/components/nutrition/FoodRow';
import { MealChips } from '@/components/nutrition/MealChips';
import { MEALS, MEAL_INFO, localDay } from '@/lib/nutritionFormat';
import { FoodService } from '@/services/foodService';
import { NutritionService } from '@/services/nutritionService';
import { useFoodFlow } from '@/store/foodFlow';
import type { AnyFood, CustomItem, FoodItem, Meal, RecentItem } from '@/services/types/nutrition';
import { ApiError } from '@/lib/api';

type Tab = 'recent' | 'favs' | 'mine';
const TABS: { key: Tab; label: string }[] = [
  { key: 'recent', label: 'Recent' },
  { key: 'favs', label: 'Favourites' },
  { key: 'mine', label: 'My foods' },
];

export default function FoodSearch() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' && params.date ? params.date : localDay();
  const [meal, setMeal] = useState<Meal>(MEALS.includes(params.meal as Meal) ? (params.meal as Meal) : 'BREAKFAST');

  const [tab, setTab] = useState<Tab>('recent');
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState<CustomItem[]>([]);
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [recents, setRecents] = useState<RecentItem[] | null>(null);
  const [favs, setFavs] = useState<AnyFood[] | null>(null);
  const [mine, setMine] = useState<CustomItem[] | null>(null);
  const [error, setError] = useState('');
  const request = useRef(0);

  const added = useFoodFlow((s) => s.added);
  const clearFlow = useFoodFlow((s) => s.clear);
  useEffect(() => () => clearFlow(), [clearFlow]);

  // Search as you type (waits a moment after the last key)
  const q = query.trim();
  const isSearching = q.length >= 2; // typing in the search box replaces the tab content with results
  useEffect(() => {
    if (q.length < 2) {
      request.current++;
      setCustom([]);
      setFoods([]);
      setHasMore(false);
      setSearching(false);
      setError('');
      return;
    }
    const id = ++request.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const result = await FoodService.search(q);
        if (id !== request.current) return;
        setCustom(result.custom);
        setFoods(result.foods);
        setHasMore(result.hasMore);
        setError('');
      } catch (e) {
        if (id !== request.current) return;
        setError(e instanceof ApiError ? e.message : 'Could not search');
      } finally {
        if (id === request.current) setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const result = await FoodService.search(q, foods.length);
      setFoods((prev) => [...prev, ...result.foods]);
      setHasMore(result.hasMore);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load more');
    } finally {
      setLoadingMore(false);
    }
  };

  // The other tabs reload every time they are shown (favourites and your foods can change on the next screen)
  const loadTab = useCallback(async () => {
    try {
      if (tab === 'recent') setRecents(await NutritionService.recents());
      if (tab === 'favs') setFavs(await NutritionService.favorites());
      if (tab === 'mine') setMine(await FoodService.customList());
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load');
    }
  }, [tab]);

  useFocusEffect(
    useCallback(() => {
      void loadTab();
    }, [loadTab])
  );

  const openFood = (food: AnyFood, last?: RecentItem['last']) => {
    const p: Record<string, string> = { kind: food.kind, id: food.id, date, meal };
    if (last?.grams != null) p.grams = String(last.grams);
    if (last?.servings != null) p.servings = String(last.servings);
    if (last?.portionLabel) p.portionLabel = last.portionLabel;
    router.push({ pathname: '/food-add', params: p } as any);
  };

  const createFood = () => router.push({ pathname: '/custom-food', params: { date, meal } } as any);
  const quickAdd = () => router.push({ pathname: '/quick-add', params: { date, meal } } as any);
  const done = () => router.dismissTo('/(tabs)/nutrition' as any);

  const hint = (text: string) => <Text className="text-[#7186A1] text-center mt-10 px-6">{text}</Text>;

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader
        title="Add food"
        right={
          <TouchableOpacity onPress={quickAdd} activeOpacity={0.8} className="bg-[#192C46] border border-[#344C66] rounded-full px-4 py-2.5">
            <Text className="text-[#DCE6F4] font-bold text-sm">Quick add</Text>
          </TouchableOpacity>
        }
      />

      <View className="px-5 pt-4">
        <MealChips value={meal} onChange={setMeal} />
        <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 mt-1">
          <Ionicons name="search" size={18} color="#7186A1" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search foods, e.g. chicken breast"
            placeholderTextColor="#7186A1"
            selectionColor="#719AD1"
            autoCorrect={false}
            returnKeyType="search"
            className="flex-1 h-12 ml-3 text-[#F1F5FB] text-base"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={10} className="mr-3">
              <Ionicons name="close-circle" size={18} color="#7186A1" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => router.push({ pathname: '/barcode-scan', params: { date, meal } } as any)} hitSlop={8} accessibilityLabel="Scan a barcode">
            <Ionicons name="barcode-outline" size={24} color="#8CB5EC" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          onPress={() => router.push({ pathname: '/ai-log', params: { date, meal } } as any)}
          activeOpacity={0.85}
          className="flex-row items-center bg-[#142238] border border-[#344C66] rounded-2xl px-4 py-3 mt-3"
        >
          <Ionicons name="sparkles" size={18} color="#8CB5EC" />
          <View className="flex-1 ml-3">
            <Text className="text-[#F1F5FB] font-bold">Log by text</Text>
            <Text className="text-[#91A5C0] text-xs mt-0.5">Type “3 eggs and a cup of rice” and check the result</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#7186A1" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.push({ pathname: '/ai-ask', params: { date, meal } } as any)}
          activeOpacity={0.85}
          className="flex-row items-center bg-[#142238] border border-[#344C66] rounded-2xl px-4 py-3 mt-2"
        >
          <Ionicons name="chatbubble-ellipses" size={18} color="#8CB5EC" />
          <View className="flex-1 ml-3">
            <Text className="text-[#F1F5FB] font-bold">Ask about your food</Text>
            <Text className="text-[#91A5C0] text-xs mt-0.5">“How much protein is left?” or “What should I have for dinner?”</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#7186A1" />
        </TouchableOpacity>

        <View className="flex-row mt-3 mb-1">
          {TABS.map((t) => (
            <TouchableOpacity
              key={t.key}
              onPress={() => {
                setQuery('');
                setTab(t.key);
              }}
              activeOpacity={0.8}
              className={`px-3.5 py-2 rounded-full mr-2 ${!isSearching && tab === t.key ? 'bg-[#719AD1]' : 'bg-[#142238] border border-[#263B55]'}`}
            >
              <Text className={`text-sm font-semibold ${!isSearching && tab === t.key ? 'text-[#0B1422]' : 'text-[#DCE6F4]'}`}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {error ? <Text className="text-[#F2A0A0] text-center mb-3">{error}</Text> : null}

        {isSearching ? (
          <>
              {searching && custom.length === 0 && foods.length === 0 ? <ActivityIndicator color="#8CB5EC" className="mt-8" /> : null}
              {custom.length > 0 ? (
                <>
                  <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mb-2">MY FOODS</Text>
                  {custom.map((f) => (
                    <FoodRow key={f.id} food={f} onPress={() => openFood(f)} />
                  ))}
                  <View className="h-3" />
                </>
              ) : null}
              {foods.map((f) => (
                <FoodRow key={f.id} food={f} onPress={() => openFood(f)} />
              ))}
              {!searching && custom.length === 0 && foods.length === 0 && !error ? (
                <View className="items-center mt-8">
                  <Text className="text-[#91A5C0] text-center">No foods found for "{q}".</Text>
                  <TouchableOpacity onPress={createFood} className="mt-3 bg-[#719AD1] px-5 py-3 rounded-full">
                    <Text className="text-[#0B1422] font-bold">Create your own food</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
              {hasMore ? (
                <TouchableOpacity onPress={loadMore} disabled={loadingMore} className="self-center mt-2 bg-[#192C46] border border-[#344C66] px-5 py-2.5 rounded-full">
                  {loadingMore ? <ActivityIndicator color="#8CB5EC" /> : <Text className="text-[#DCE6F4] font-bold">Show more</Text>}
                </TouchableOpacity>
              ) : null}
          </>
        ) : null}

        {!isSearching && tab === 'recent' ? (
          recents === null ? (
            <ActivityIndicator color="#8CB5EC" className="mt-8" />
          ) : recents.length === 0 ? (
            hint('Search above to find a food. Foods you log will show up here for quick re-adding.')
          ) : (
            recents.map((r) => <FoodRow key={r.food.id} food={r.food} onPress={() => openFood(r.food, r.last)} />)
          )
        ) : null}

        {!isSearching && tab === 'favs' ? (
          favs === null ? (
            <ActivityIndicator color="#8CB5EC" className="mt-8" />
          ) : favs.length === 0 ? (
            hint('Tap the heart on a food to keep it here.')
          ) : (
            favs.map((f) => <FoodRow key={f.id} food={f} onPress={() => openFood(f)} />)
          )
        ) : null}

        {!isSearching && tab === 'mine' ? (
          <>
            <TouchableOpacity onPress={createFood} activeOpacity={0.85} className="flex-row items-center justify-center bg-[#719AD1] rounded-2xl h-12 mb-4">
              <Ionicons name="add" size={20} color="#0B1422" />
              <Text className="text-[#0B1422] font-bold ml-1">Create a food</Text>
            </TouchableOpacity>
            {mine === null ? (
              <ActivityIndicator color="#8CB5EC" className="mt-6" />
            ) : mine.length === 0 ? (
              hint('Foods you create are private. Only you can see them.')
            ) : (
              mine.map((f) => (
                <FoodRow
                  key={f.id}
                  food={f}
                  onPress={() => openFood(f)}
                  right={
                    <TouchableOpacity onPress={() => router.push({ pathname: '/custom-food', params: { id: f.id } } as any)} hitSlop={10} className="w-9 h-9 rounded-full bg-[#192C46] items-center justify-center">
                      <Ionicons name="create-outline" size={18} color="#8CB5EC" />
                    </TouchableOpacity>
                  }
                />
              ))
            )}
          </>
        ) : null}
      </ScrollView>

      {added.length > 0 ? (
        <View className="flex-row items-center bg-[#142238] border-t border-[#263B55] px-5 py-3">
          <Ionicons name="checkmark-circle" size={22} color="#5BD6A0" />
          <Text className="text-[#DCE6F4] flex-1 ml-3" numberOfLines={1}>
            Added to {MEAL_INFO[meal].label}: {added.join(', ')}
          </Text>
          <TouchableOpacity onPress={done} activeOpacity={0.85} className="bg-[#719AD1] px-5 py-2.5 rounded-full ml-3">
            <Text className="text-[#0B1422] font-bold">Done</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </SafeAreaView>
  );
}