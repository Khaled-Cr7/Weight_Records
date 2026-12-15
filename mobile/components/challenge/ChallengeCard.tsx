import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { KINDS, ordinal, RANK_COLORS, timeLeft } from '@/lib/challengeFormat';
import type { ChallengeListItem } from '@/services/types/challenge';
import { BadgeChip } from './BoardRow';

import { C } from '@/lib/theme';
// A challenge in the list: a coloured icon tile, the rule, time left and your place
export function ChallengeCard({ item, onPress, right }: { item: ChallengeListItem; onPress: () => void; right?: React.ReactNode }) {
  const look = KINDS[item.kind];
  const medal = item.myRank && item.myRank <= 3 ? RANK_COLORS[item.myRank - 1] : null;

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} className="bg-th-card border border-th-line rounded-3xl p-3 mb-3 overflow-hidden">
      <View className="flex-row items-center">
        <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={look.icon} size={28} color="#FFFFFF" />
        </LinearGradient>

        <View className="flex-1 ml-3">
          <View className="flex-row items-center">
            <Text className="text-th-text font-extrabold text-base flex-shrink" numberOfLines={1}>
              {item.name}
            </Text>
            {item.myBadge ? <BadgeChip badge={item.myBadge} /> : null}
          </View>
          <Text className="text-th-muted text-xs mt-1" numberOfLines={1}>
            {item.rule}
          </Text>
          <Text style={{ color: look.accent }} className="text-xs font-semibold mt-1">
            {item.ended ? 'Finished' : timeLeft(item.endAt)} · {item.memberCount} {item.memberCount === 1 ? 'person' : 'people'}
          </Text>
        </View>

        {right ??
          (item.myRank ? (
            <View className="items-center ml-2">
              {medal ? <Ionicons name="medal" size={20} color={medal} /> : null}
              <Text style={{ color: medal ?? C.accent }} className="text-xl font-black">
                {ordinal(item.myRank)}
              </Text>
            </View>
          ) : null)}
      </View>

      {item.myProgress !== null && !item.ended ? (
        <View className="h-1.5 rounded-full bg-th-bg mt-3 overflow-hidden">
          <View style={{ width: `${Math.max(3, Math.round(item.myProgress * 100))}%`, backgroundColor: look.accent }} className="h-full rounded-full" />
        </View>
      ) : null}
    </TouchableOpacity>
  );
}
