import React, { useCallback, useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useFocusEffect, useRouter } from 'expo-router';
import { SET_STYLE } from '@/lib/setStyle';
import { formatDate } from '@/lib/workoutFormat';
import { WorkoutService } from '@/services/workoutService';
import type { ExerciseStats, RecordSet } from '@/services/types/workout';
import { formatWeight, toDisplay } from '@/lib/units';

import { C } from '@/lib/theme';
function Record({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <View className="bg-th-well border border-th-raise rounded-2xl p-3" style={{ width: '48%' }}>
      <Text className="text-th-dim text-[10px] font-bold tracking-widest">{label}</Text>
      <Text className="text-th-text text-lg font-bold mt-1" numberOfLines={1}>
        {value}
      </Text>
      {detail ? (
        <Text className="text-th-muted text-xs mt-0.5" numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

const kg = (value: number) => formatWeight(value);
const setLine = (set: RecordSet) => (set.weightKg ? `${kg(set.weightKg)} x ${set.reps}` : `${set.reps} reps`);

// "Your history" block for the exercise page: personal records and recent sessions
export function ExerciseHistory({ exerciseId }: { exerciseId: string }) {
  const router = useRouter();
  const [stats, setStats] = useState<ExerciseStats | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      WorkoutService.exerciseStats(exerciseId)
        .then((data) => {
          if (cancelled) return;
          setStats(data);
          setStatus('ready');
        })
        .catch(() => {
          if (!cancelled) setStatus((current) => (current === 'ready' ? current : 'error'));
        });
      return () => {
        cancelled = true;
      };
    }, [exerciseId])
  );

  if (status === 'loading') {
    return (
      <View className="mt-8 items-center">
        <ActivityIndicator color={C.accent} />
      </View>
    );
  }
  if (status === 'error' || !stats) return null;

  const { records } = stats;

  return (
    <View className="mt-8">
      <Text className="text-th-text text-xl font-bold mb-3">Your history</Text>

      {stats.totalSessions === 0 ? (
        <View className="bg-th-card border border-th-line rounded-2xl p-4">
          <Text className="text-th-muted text-sm">You haven't done this exercise in a finished workout yet.</Text>
        </View>
      ) : (
        <>
          <View className="flex-row flex-wrap justify-between" style={{ rowGap: 10 }}>
            {records.heaviest && <Record label="HEAVIEST" value={kg(records.heaviest.weightKg ?? 0)} detail={`x ${records.heaviest.reps} reps`} />}
            {records.mostReps && <Record label="MOST REPS" value={`${records.mostReps.reps} reps`} detail={records.mostReps.weightKg ? kg(records.mostReps.weightKg) : 'bodyweight'} />}
            {records.bestVolumeSet && <Record label="BEST SET" value={setLine(records.bestVolumeSet)} detail="weight x reps" />}
            {records.estimatedOneRepMaxKg !== null && <Record label="EST. 1 REP MAX" value={kg(records.estimatedOneRepMaxKg)} detail="estimate" />}
            <Record label="SESSIONS" value={String(stats.totalSessions)} />
          </View>

          <Text className="text-th-dim text-[10px] font-bold tracking-widest mt-6 mb-2">RECENT SESSIONS</Text>
          {stats.sessions.map((session) => (
            <TouchableOpacity
              key={session.id}
              onPress={() => router.push({ pathname: '/workout/summary', params: { id: session.id } } as any)}
              activeOpacity={0.8}
              className="bg-th-card border border-th-line rounded-2xl p-3 mb-2"
            >
              <View className="flex-row items-center">
                <Text className="text-th-text2 font-semibold flex-1" numberOfLines={1}>
                  {session.name}
                </Text>
                <Text className="text-th-dim text-xs">{formatDate(session.date)}</Text>
              </View>
              <View className="flex-row flex-wrap gap-2 mt-2">
                {session.sets.map((set, index) => {
                  const style = SET_STYLE[set.setType];
                  return (
                    <View key={index} style={{ backgroundColor: style.bg, borderColor: style.border, borderWidth: 1 }} className="rounded-lg px-2 py-1">
                      <Text style={{ color: style.text }} className="text-xs font-semibold">
                        {set.weightKg ? `${toDisplay(set.weightKg)} x ${set.reps ?? '-'}` : `${set.reps ?? '-'} reps`}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </TouchableOpacity>
          ))}
        </>
      )}
    </View>
  );
}