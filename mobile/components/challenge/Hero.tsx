import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { KINDS, timeLeft } from '@/lib/challengeFormat';
import type { ChallengeKind } from '@/services/types/challenge';

function Chip({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <View className="flex-row items-center bg-black/25 rounded-full px-3 py-1.5 mr-2">
      <Ionicons name={icon} size={13} color="#FFFFFF" />
      <Text className="text-white text-xs font-semibold ml-1.5">{text}</Text>
    </View>
  );
}

// The big coloured header of a challenge
export function Hero({
  kind,
  name,
  rule,
  endAt,
  ended,
  members,
  creatorName,
}: {
  kind: ChallengeKind;
  name: string;
  rule: string;
  endAt: string;
  ended: boolean;
  members: number;
  creatorName?: string;
}) {
  const look = KINDS[kind];
  return (
    <LinearGradient colors={look.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, padding: 20, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -18, bottom: -22, opacity: 0.16 }}>
        <Ionicons name={look.icon} size={150} color="#FFFFFF" />
      </View>

      <Text className="text-white/80 text-xs font-bold tracking-widest">{look.title.toUpperCase()}</Text>
      <Text className="text-white text-3xl font-extrabold mt-1" numberOfLines={2}>
        {name}
      </Text>
      <Text className="text-white/90 text-sm mt-2">{rule}</Text>

      <View className="flex-row flex-wrap mt-4">
        <Chip icon={ended ? 'flag' : 'time-outline'} text={ended ? 'Finished' : timeLeft(endAt)} />
        <Chip icon="people-outline" text={`${members} ${members === 1 ? 'person' : 'people'}`} />
        {creatorName ? <Chip icon="person-outline" text={creatorName} /> : null}
      </View>
    </LinearGradient>
  );
}
