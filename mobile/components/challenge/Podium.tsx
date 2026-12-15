import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/Avatar';
import { RANK_COLORS } from '@/lib/challengeFormat';
import type { LeaderboardRow } from '@/services/types/challenge';

import { C } from '@/lib/theme';
const HEIGHTS = [118, 88, 68];
const AVATAR = [66, 54, 54];

function Step({ row, place, isMe }: { row: LeaderboardRow; place: number; isMe: boolean }) {
  const color = RANK_COLORS[Math.min(2, row.rank - 1)] ?? RANK_COLORS[2];
  return (
    <View className="flex-1 items-center justify-end mx-1">
      {place === 0 ? <Ionicons name="trophy" size={22} color={RANK_COLORS[0]} style={{ marginBottom: 4 }} /> : null}
      <View style={{ borderWidth: 3, borderColor: color, borderRadius: 40, padding: 2 }}>
        <Avatar user={row.user} size={AVATAR[place]} />
      </View>
      <Text className="text-th-text font-bold text-sm mt-2" numberOfLines={1}>
        {isMe ? 'You' : row.user.displayName || row.user.username}
      </Text>
      <Text style={{ color }} className="font-extrabold text-xs mt-0.5 text-center" numberOfLines={2}>
        {row.label}
      </Text>
      <LinearGradient
        colors={[color, C.card]}
        style={{ height: HEIGHTS[place], width: '100%', borderTopLeftRadius: 14, borderTopRightRadius: 14, marginTop: 8, alignItems: 'center', paddingTop: 8 }}
      >
        <Text className="text-th-ink text-2xl font-black">{row.rank}</Text>
      </LinearGradient>
    </View>
  );
}

// The top three on steps: 2nd, 1st, 3rd
export function Podium({ rows, meId }: { rows: LeaderboardRow[]; meId?: string }) {
  const top = rows.slice(0, 3);
  const order = top.length >= 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0];
  return (
    <View className="flex-row items-end mb-4 px-1">
      {order.map((index) => (
        <Step key={top[index].user.id} row={top[index]} place={Math.min(index, 2)} isMe={top[index].user.id === meId} />
      ))}
    </View>
  );
}
