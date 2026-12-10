import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { plural } from '@/lib/routineFormat';
import { formatDuration, formatKg } from '@/lib/workoutFormat';
import { WorkoutService } from '@/services/workoutService';
import type { HistoryFilters, HistoryPage, WorkoutListItem } from '@/services/types/workout';

const PAGE = 20;

type Period = 'all' | '7d' | '30d' | '90d' | 'year';
const PERIODS: { key: Period; label: string }[] = [
  { key: 'all', label: 'All time' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: '3 months' },
  { key: 'year', label: 'This year' },
];
const MUSCLES = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'forearms', 'traps', 'lower back'];

function periodStart(period: Period): string | undefined {
  const now = new Date();
  if (period === 'all') return undefined;
  if (period === 'year') return new Date(now.getFullYear(), 0, 1).toISOString();
  const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
  return new Date(now.getTime() - days * 86400000).toISOString();
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function Chip({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon?: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      className={`h-9 px-3 rounded-full flex-row items-center border mr-2 ${active ? 'bg-[#1D3558] border-[#2F5185]' : 'bg-[#142238] border-[#263B55]'}`}
    >
      {icon && <Ionicons name={icon} size={14} color={active ? '#8CB5EC' : '#7186A1'} style={{ marginRight: 6 }} />}
      <Text className={`text-xs font-semibold capitalize ${active ? 'text-[#8CB5EC]' : 'text-[#91A5C0]'}`}>{label}</Text>
    </TouchableOpacity>
  );
}

function Pill({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <View className="flex-row items-center bg-[#0F1B2E] border border-[#1C2E47] rounded-lg px-2 h-7 mr-2 mb-1">
      <Ionicons name={icon} size={12} color="#8CB5EC" />
      <Text className="text-[#DCE6F4] text-xs font-semibold ml-1.5">{text}</Text>
    </View>
  );
}

function WorkoutCard({ item, onPress }: { item: WorkoutListItem; onPress: () => void }) {
  const date = new Date(item.finishedAt ?? item.startedAt);
  const shown = item.exerciseNames.slice(0, 3).join(', ');
  const more = item.exerciseNames.length - 3;

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} className="bg-[#142238] border border-[#263B55] rounded-3xl p-3 mb-3 flex-row">
      <View className="w-14 rounded-2xl bg-[#1D3558] border border-[#2F5185] items-center justify-center py-2 mr-3">
        <Text className="text-[#8CB5EC] text-[10px] font-bold tracking-widest">{WEEKDAYS[date.getDay()].toUpperCase()}</Text>
        <Text className="text-[#F1F5FB] text-2xl font-bold">{date.getDate()}</Text>
        <Text className="text-[#91A5C0] text-[10px] font-semibold">{MONTHS[date.getMonth()].slice(0, 3).toUpperCase()}</Text>
      </View>

      <View className="flex-1">
        <Text className="text-[#F1F5FB] font-bold text-base" numberOfLines={1}>
          {item.name}
        </Text>

        <View className="flex-row flex-wrap mt-2">
          <Pill icon="time-outline" text={formatDuration(item.durationSeconds)} />
          <Pill icon="layers-outline" text={plural(item.setCount, 'set')} />
          {item.volumeKg > 0 && <Pill icon="barbell-outline" text={formatKg(item.volumeKg)} />}
        </View>

        {item.muscles.length > 0 && (
          <View className="flex-row flex-wrap mt-1">
            {item.muscles.map((muscle) => (
              <View key={muscle} className="bg-[#719AD1] rounded-full px-2.5 py-0.5 mr-1.5 mb-1">
                <Text className="text-[#0B1422] text-[10px] font-bold capitalize">{`${muscle} `}</Text>
              </View>
            ))}
          </View>
        )}

        <Text className="text-[#91A5C0] text-xs mt-1" numberOfLines={2}>
          {shown}
          {more > 0 ? `  +${more} more` : ''}
        </Text>

        {item.notes ? (
          <View className="flex-row items-center mt-2">
            <Ionicons name="create-outline" size={12} color="#8CB5EC" />
            <Text className="text-[#8CB5EC] text-xs ml-1.5 flex-1" numberOfLines={1}>
              {`Note: ${item.notes}`}
            </Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export default function WorkoutHistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [muscle, setMuscle] = useState<string | null>(null);
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [oldestFirst, setOldestFirst] = useState(false);

  const [items, setItems] = useState<WorkoutListItem[]>([]);
  const [summary, setSummary] = useState<HistoryPage['summary'] | null>(null);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const requestId = useRef(0);

  // Wait a moment after typing before searching
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo<HistoryFilters>(
    () => ({ q: query || undefined, from: periodStart(period), muscle: muscle ?? undefined, hasNote: onlyNotes, order: oldestFirst ? 'oldest' : 'newest' }),
    [query, period, muscle, onlyNotes, oldestFirst]
  );

  const load = useCallback(() => {
    const id = ++requestId.current;
    WorkoutService.history(PAGE, 0, filters)
      .then((data) => {
        if (id !== requestId.current) return;
        setItems(data.items);
        setTotal(data.total);
        setSummary(data.summary);
        setStatus('ready');
      })
      .catch(() => {
        if (id === requestId.current) setStatus((current) => (current === 'ready' ? current : 'error'));
      });
  }, [filters]);

  // Loads again when a filter changes and whenever the screen is shown (a workout may have been edited or deleted)
  useFocusEffect(load);

  const loadMore = async () => {
    setLoadingMore(true);
    const id = requestId.current;
    try {
      const data = await WorkoutService.history(PAGE, items.length, filters);
      if (id === requestId.current) setItems((current) => [...current, ...data.items]);
    } catch {
      // keep what we have; the button stays so they can try again
    } finally {
      setLoadingMore(false);
    }
  };

  const filtering = query !== '' || period !== 'all' || muscle !== null || onlyNotes;
  const clearFilters = () => {
    setSearch('');
    setQuery('');
    setPeriod('all');
    setMuscle(null);
    setOnlyNotes(false);
  };

  // Group the loaded workouts by month
  const groups = useMemo(() => {
    const result: { key: string; title: string; items: WorkoutListItem[] }[] = [];
    for (const item of items) {
      const date = new Date(item.finishedAt ?? item.startedAt);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      const last = result[result.length - 1];
      if (last && last.key === key) last.items.push(item);
      else result.push({ key, title: `${MONTHS[date.getMonth()]} ${date.getFullYear()}`, items: [item] });
    }
    return result;
  }, [items]);

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="History" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + 80 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Search */}
        <View className="px-5">
          <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-3 h-12">
            <Ionicons name="search-outline" size={18} color="#7186A1" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search workouts, exercises or notes"
              placeholderTextColor="#506680"
              returnKeyType="search"
              className="flex-1 ml-2 text-[#F1F5FB]"
              style={{ padding: 0, fontSize: 15 }}
            />
            {search !== '' && (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={10}>
                <Ionicons name="close-circle" size={18} color="#7186A1" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* When */}
        <Text className="text-[#7186A1] text-[10px] font-bold tracking-widest mt-5 mb-2 px-5">WHEN</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20 }} keyboardShouldPersistTaps="handled">
          {PERIODS.map((item) => (
            <Chip key={item.key} label={item.label} active={period === item.key} onPress={() => setPeriod(item.key)} />
          ))}
        </ScrollView>

        {/* Muscle */}
        <Text className="text-[#7186A1] text-[10px] font-bold tracking-widest mt-4 mb-2 px-5">MUSCLE TRAINED</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20 }} keyboardShouldPersistTaps="handled">
          <Chip label="Any" active={muscle === null} onPress={() => setMuscle(null)} />
          {MUSCLES.map((name) => (
            <Chip key={name} label={name} active={muscle === name} onPress={() => setMuscle(muscle === name ? null : name)} />
          ))}
        </ScrollView>

        {/* Other */}
        <View className="flex-row px-5 mt-4">
          <Chip label="With a note" icon="create-outline" active={onlyNotes} onPress={() => setOnlyNotes((current) => !current)} />
          <Chip
            label={oldestFirst ? 'Oldest first' : 'Newest first'}
            icon={oldestFirst ? 'arrow-up-outline' : 'arrow-down-outline'}
            active={oldestFirst}
            onPress={() => setOldestFirst((current) => !current)}
          />
          {filtering && (
            <TouchableOpacity onPress={clearFilters} className="h-9 px-3 items-center justify-center">
              <Text className="text-[#F2A0A0] text-xs font-semibold">Clear filters</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Totals for what is shown */}
        {summary && status === 'ready' && (
          <View className="flex-row px-5 mt-5 gap-2">
            {[
              { label: 'WORKOUTS', value: String(summary.workouts) },
              { label: 'TIME', value: formatDuration(summary.totalSeconds) },
              { label: 'SETS', value: String(summary.totalSets) },
              { label: 'VOLUME', value: formatKg(summary.volumeKg) },
            ].map((stat) => (
              <View key={stat.label} className="flex-1 bg-[#192C46] border border-[#344C66] rounded-2xl py-3 px-2 items-center">
                <Text className="text-[#7186A1] text-[9px] font-bold tracking-widest">{stat.label}</Text>
                <Text className="text-[#F1F5FB] font-bold mt-1 text-sm" numberOfLines={1} adjustsFontSizeToFit>
                  {stat.value}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* List */}
        <View className="px-5 mt-5">
          {status === 'loading' && (
            <View className="py-12 items-center">
              <ActivityIndicator color="#8CB5EC" />
            </View>
          )}

          {status === 'error' && (
            <View className="py-12 items-center">
              <Text className="text-[#91A5C0] text-center">Couldn't load your workouts.</Text>
              <TouchableOpacity onPress={load} className="bg-[#719AD1] h-11 px-6 rounded-xl items-center justify-center mt-4">
                <Text className="text-[#0B1422] font-bold">Try again</Text>
              </TouchableOpacity>
            </View>
          )}

          {status === 'ready' && items.length === 0 && (
            <View className="bg-[#142238] border border-[#263B55] rounded-2xl p-4">
              <Text className="text-[#91A5C0] text-sm">
                {filtering ? 'No workouts match these filters.' : 'No finished workouts yet. Your first one will show up here.'}
              </Text>
            </View>
          )}

          {status === 'ready' &&
            groups.map((group) => (
              <View key={group.key}>
                <View className="flex-row items-center mb-3 mt-2">
                  <Text className="text-[#F1F5FB] text-lg font-bold flex-1">{group.title}</Text>
                  <Text className="text-[#7186A1] text-xs">{plural(group.items.length, 'workout')}</Text>
                </View>
                {group.items.map((item) => (
                  <WorkoutCard key={item.id} item={item} onPress={() => router.push({ pathname: '/workout/summary', params: { id: item.id } } as any)} />
                ))}
              </View>
            ))}

          {status === 'ready' && items.length < total && (
            <TouchableOpacity
              onPress={loadMore}
              disabled={loadingMore}
              className="h-12 rounded-xl border border-[#263B55] items-center justify-center mt-1"
            >
              {loadingMore ? <ActivityIndicator color="#8CB5EC" /> : <Text className="text-[#8CB5EC] font-semibold">{`Load more (${total - items.length} left)`}</Text>}
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}