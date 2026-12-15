import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/Avatar';
import { BADGE_STYLE, RANK_COLORS } from '@/lib/challengeFormat';
import type { LeaderboardRow } from '@/services/types/challenge';

import { C } from '@/lib/theme';
const ordinalSuffix = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');

// The place in the standings as a plain number (1st, 2nd...), in gold, silver or bronze for the top three.
// A plain number reads more clearly next to the round avatar than a second circle did.
export function RankLabel({ rank, width = 34 }: { rank: number; width?: number }) {
  const medal = rank >= 1 && rank <= 3;
  const color = medal ? RANK_COLORS[rank - 1] : C.dim;
  return (
    <View style={{ width }} className="flex-row items-start justify-center">
      <Text style={{ color, fontSize: medal ? 20 : 17, lineHeight: medal ? 24 : 21 }} className="font-extrabold">
        {rank}
      </Text>
      <Text style={{ color, fontSize: 10, lineHeight: 14 }} className="font-bold">
        {ordinalSuffix(rank)}
      </Text>
    </View>
  );
}

export function BadgeChip({ badge }: { badge: string }) {
  const style = BADGE_STYLE[badge];
  if (!style) return null;
  return (
    <View style={{ backgroundColor: style.bg }} className="flex-row items-center rounded-full px-2 py-0.5 ml-2">
      {badge === 'WINNER' ? <Ionicons name="trophy" size={10} color={style.fg} /> : null}
      <Text style={{ color: style.fg }} className="text-[10px] font-extrabold ml-0.5">
        {style.text}
      </Text>
    </View>
  );
}

// One person on a leaderboard: rank, avatar, name, result, badge and a progress bar
export function BoardRow({
  row,
  isMe,
  accent,
  dim,
}: {
  row: LeaderboardRow;
  isMe: boolean;
  accent: string;
  dim?: boolean;
}) {
  return (
    <View
      style={isMe ? { borderColor: accent, backgroundColor: C.sel2 } : undefined}
      className={`rounded-2xl p-3 mb-2 border ${isMe ? '' : 'bg-th-card border-th-line'} ${dim ? 'opacity-60' : ''}`}
    >
      <View className="flex-row items-center">
        <RankLabel rank={row.rank} />
        <View
          className="ml-2"
          style={row.rank <= 3 ? { borderWidth: 2, borderColor: RANK_COLORS[row.rank - 1], borderRadius: 26, padding: 2 } : { padding: 4 }}
        >
          <Avatar user={row.user} size={40} />
        </View>
        <View className="ml-3 flex-1">
          <View className="flex-row items-center">
            <Text className="text-th-text font-bold text-base flex-shrink" numberOfLines={1}>
              {isMe ? 'You' : row.user.displayName || row.user.username}
            </Text>
            {row.badge ? <BadgeChip badge={row.badge} /> : null}
          </View>
          {row.sub ? (
            <Text className="text-th-muted text-xs mt-0.5" numberOfLines={1}>
              {row.sub}
            </Text>
          ) : null}
        </View>
        <Text style={{ color: accent }} className="font-extrabold text-sm ml-2 max-w-[44%] text-right" numberOfLines={2}>
          {row.label}
        </Text>
      </View>

      {row.progress !== null ? (
        <View className="h-1.5 rounded-full bg-th-bg mt-3 overflow-hidden">
          <View style={{ width: `${Math.max(2, Math.round(row.progress * 100))}%`, backgroundColor: accent }} className="h-full rounded-full" />
        </View>
      ) : null}
    </View>
  );
}
