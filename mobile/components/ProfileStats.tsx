import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import type { ProfileStats as Stats } from '@/services/types/social';

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <View className="flex-1 bg-[#142238] border border-[#263B55] rounded-2xl py-4 items-center mx-1">
      <Text className="text-[#F1F5FB] text-2xl font-bold">{value}</Text>
      <Text className="text-[#91A5C0] text-xs mt-1">{label}</Text>
    </View>
  );
}

export function ProfileStats({ stats }: { stats: Stats }) {
  const last = stats.lastWorkoutAt
    ? new Date(stats.lastWorkoutAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    : 'None yet';

  return (
    <View>
      <View className="flex-row -mx-1">
        <Tile value={String(stats.workoutCount)} label="Workouts" />
        <Tile value={String(stats.last30Days)} label="Last 30 days" />
        <Tile value={`${stats.weekStreak}`} label="Week streak" />
      </View>
      <Text className="text-[#91A5C0] text-xs mt-3 text-center">Last workout: {last}</Text>
    </View>
  );
}