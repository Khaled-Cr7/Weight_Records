import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/Avatar';
import { BADGE_STYLE, RANK_COLORS } from '@/lib/challengeFormat';
import type { LeaderboardRow } from '@/services/types/challenge';

export function RankBubble({ rank, size = 32 }: { rank: number; size?: number }) {
  const medal = rank >= 1 && rank <= 3;
  const color = medal ? RANK_COLORS[rank - 1] : '#263B55';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: medal ? color : '#192C46', borderWidth: medal ? 0 : 1, borderColor: color }} className="items-center justify-center">
      <Text style={{ color: medal ? '#0B1422' : '#91A5C0', fontSize: size * 0.42 }} className="font-extrabold">
        {rank}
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
      style={isMe ? { borderColor: accent, backgroundColor: '#17294A' } : undefined}
      className={`rounded-2xl p-3 mb-2 border ${isMe ? '' : 'bg-[#142238] border-[#263B55]'} ${dim ? 'opacity-60' : ''}`}
    >
      <View className="flex-row items-center">
        <RankBubble rank={row.rank} />
        <View className="ml-3">
          <Avatar user={row.user} size={42} />
        </View>
        <View className="ml-3 flex-1">
          <View className="flex-row items-center">
            <Text className="text-[#F1F5FB] font-bold text-base flex-shrink" numberOfLines={1}>
              {isMe ? 'You' : row.user.displayName || row.user.username}
            </Text>
            {row.badge ? <BadgeChip badge={row.badge} /> : null}
          </View>
          {row.sub ? (
            <Text className="text-[#91A5C0] text-xs mt-0.5" numberOfLines={1}>
              {row.sub}
            </Text>
          ) : null}
        </View>
        <Text style={{ color: accent }} className="font-extrabold text-sm ml-2 max-w-[44%] text-right" numberOfLines={2}>
          {row.label}
        </Text>
      </View>

      {row.progress !== null ? (
        <View className="h-1.5 rounded-full bg-[#0B1422] mt-3 overflow-hidden">
          <View style={{ width: `${Math.max(2, Math.round(row.progress * 100))}%`, backgroundColor: accent }} className="h-full rounded-full" />
        </View>
      ) : null}
    </View>
  );
}
