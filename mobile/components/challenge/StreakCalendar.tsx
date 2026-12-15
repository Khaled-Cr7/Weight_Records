import React, { useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/Avatar';
import type { LeaderboardRow, StreakInfo } from '@/services/types/challenge';

import { C } from '@/lib/theme';
const DAY_MS = 24 * 3600 * 1000;
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const ORANGE = '#F08A3C';

function Cell({ state, label }: { state: 'trained' | 'today' | 'rest' | 'future'; label: number }) {
  const base = { width: 34, height: 34, borderRadius: 11 };
  if (state === 'trained') {
    return (
      <View style={{ ...base, backgroundColor: C.green }} className="items-center justify-center">
        <Ionicons name="checkmark" size={18} color={C.ink} />
      </View>
    );
  }
  if (state === 'today') {
    return (
      <View style={{ ...base, borderWidth: 2, borderColor: ORANGE }} className="items-center justify-center">
        <Text className="text-th-orange text-xs font-bold">{label}</Text>
      </View>
    );
  }
  return (
    <View style={{ ...base, backgroundColor: state === 'rest' ? C.card : 'transparent', borderWidth: state === 'future' ? 1 : 0, borderColor: C.raise2 }} className="items-center justify-center">
      <Text style={{ color: state === 'rest' ? C.faint2 : C.line2 }} className="text-xs">
        {label}
      </Text>
    </View>
  );
}

// Weeks as rows, days as squares: green = trained, dark = rest. A chip at the end shows how each week went.
export function StreakCalendar({
  streak,
  startAt,
  rows,
  meId,
}: {
  streak: StreakInfo;
  startAt: string;
  rows: LeaderboardRow[];
  meId?: string;
}) {
  const firstMember = streak.members.find((m) => m.userId === meId) ?? streak.members[0];
  const [selected, setSelected] = useState<string | null>(null);
  const member = streak.members.find((m) => m.userId === (selected ?? firstMember?.userId)) ?? firstMember;
  if (!member) return null;

  const startMs = new Date(startAt).getTime();
  const trained = new Set(member.trained);
  const startWeekday = new Date(startMs).getDay();
  const letters = Array.from({ length: 7 }, (_, i) => LETTERS[(startWeekday + i) % 7]);
  const livesLeft = Math.max(0, streak.lives - member.misses);
  const who = rows.find((r) => r.user.id === member.userId);

  return (
    <View className="bg-th-card border border-th-line rounded-3xl p-4 mb-5">
      <View className="flex-row items-center">
        <Ionicons name="calendar-outline" size={18} color={C.orange} />
        <Text className="text-th-text font-bold text-base ml-2 flex-1">Training calendar</Text>
        <Text className="text-th-muted text-xs">
          {streak.perWeek} train · {7 - streak.perWeek} rest
        </Text>
      </View>

      {streak.members.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3" contentContainerStyle={{ paddingRight: 8 }}>
          {streak.members.map((m) => {
            const row = rows.find((r) => r.user.id === m.userId);
            if (!row) return null;
            const on = m.userId === member.userId;
            return (
              <TouchableOpacity key={m.userId} onPress={() => setSelected(m.userId)} activeOpacity={0.8} className="mr-3 items-center">
                <View style={{ borderWidth: 2, borderColor: on ? ORANGE : 'transparent', borderRadius: 30, padding: 2, opacity: m.outWeek !== null ? 0.45 : 1 }}>
                  <Avatar user={row.user} size={38} />
                </View>
                <Text className={`text-[10px] mt-1 ${on ? 'text-th-orange font-bold' : 'text-th-muted'}`} numberOfLines={1} style={{ maxWidth: 56 }}>
                  {m.userId === meId ? 'You' : row.user.displayName || row.user.username}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {streak.lives > 0 ? (
        <View className="flex-row items-center mt-3">
          {Array.from({ length: streak.lives }, (_, i) => (
            <Ionicons key={i} name={member.outWeek === null && i < livesLeft ? 'heart' : 'heart-dislike-outline'} size={20} color={member.outWeek === null && i < livesLeft ? '#F26D85' : C.faint2} style={{ marginRight: 4 }} />
          ))}
          <Text className="text-th-muted text-xs ml-1">
            {member.outWeek !== null ? `${who?.user.displayName ?? 'Out'} is out` : `${livesLeft} ${livesLeft === 1 ? 'life' : 'lives'} left`}
          </Text>
        </View>
      ) : null}

      <View className="flex-row items-center mt-4">
        <View style={{ width: 30 }} />
        <View className="flex-row flex-1 justify-between">
          {letters.map((letter, i) => (
            <Text key={i} style={{ width: 34 }} className="text-th-faint2 text-[11px] font-semibold text-center">
              {letter}
            </Text>
          ))}
        </View>
        <View style={{ width: 62 }} />
      </View>

      {Array.from({ length: streak.weeks }, (_, w) => {
        const count = member.trained.filter((d) => d >= w * 7 && d < w * 7 + 7).length;
        const result = member.weekResults[w];
        const current = streak.currentWeek === w;
        let chip: { text: string; fg: string; bg: string };
        if (result === 'hit') chip = { text: `${count}/${streak.perWeek}`, fg: C.green, bg: C.greenbg };
        else if (result === 'miss') chip = { text: `${count}/${streak.perWeek}`, fg: C.red, bg: C.redbg2 };
        else if (result === 'out') chip = { text: 'OUT', fg: C.red, bg: C.redbg2 };
        else if (result === 'excused') chip = { text: '-', fg: C.muted, bg: C.card2 };
        else if (current) chip = { text: `${count}/${streak.perWeek}`, fg: C.orange, bg: C.amberbg2 };
        else chip = { text: '', fg: C.faint2, bg: 'transparent' };

        return (
          <View key={w} className="flex-row items-center mt-2">
            <Text style={{ width: 30 }} className={`text-xs font-bold ${current ? 'text-th-orange' : 'text-th-faint2'}`}>
              W{w + 1}
            </Text>
            <View className="flex-row flex-1 justify-between">
              {Array.from({ length: 7 }, (_, d) => {
                const index = w * 7 + d;
                const date = new Date(startMs + index * DAY_MS).getDate();
                const state = trained.has(index) ? 'trained' : index === streak.todayIndex && streak.currentWeek !== null ? 'today' : index > streak.todayIndex ? 'future' : 'rest';
                return <Cell key={d} state={state} label={date} />;
              })}
            </View>
            <View style={{ width: 62, alignItems: 'flex-end' }}>
              {chip.text ? (
                <View style={{ backgroundColor: chip.bg }} className="rounded-full px-2.5 py-1">
                  <Text style={{ color: chip.fg }} className="text-[11px] font-extrabold">
                    {chip.text}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}

      <View className="flex-row items-center mt-4">
        <View style={{ width: 14, height: 14, borderRadius: 5, backgroundColor: C.green }} />
        <Text className="text-th-muted text-[11px] ml-1.5 mr-4">Trained</Text>
        <View style={{ width: 14, height: 14, borderRadius: 5, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }} />
        <Text className="text-th-muted text-[11px] ml-1.5 mr-4">Rest</Text>
        <View style={{ width: 14, height: 14, borderRadius: 5, borderWidth: 2, borderColor: ORANGE }} />
        <Text className="text-th-muted text-[11px] ml-1.5">Today</Text>
      </View>
    </View>
  );
}
