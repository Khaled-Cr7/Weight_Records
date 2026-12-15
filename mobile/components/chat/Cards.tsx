import React from 'react';
import { Image, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { GhostIcon } from '@/components/ui/Design';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { ChatMessage } from '@/services/types/message';

import { C } from '@/lib/theme';
// A shared program or routine
export function ShareCard({ message, onPress, onLongPress }: { message: ChatMessage; onPress: () => void; onLongPress: () => void }) {
  const share = message.share;
  const isProgram = share?.kind === 'PROGRAM';
  return (
    <TouchableOpacity onPress={onPress} onLongPress={onLongPress} delayLongPress={350} activeOpacity={0.88} style={{ width: 250 }}>
      <LinearGradient
        colors={isProgram ? ['#2B4C9B', '#7A3FA8'] : ['#14705A', '#2B6FA8']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 20, padding: 14, overflow: 'hidden' }}
      >
        <GhostIcon icon={isProgram ? 'albums' : 'barbell'} size={26} />
        <Text className="text-white/80 text-[10px] font-extrabold tracking-widest">{isProgram ? 'PROGRAM' : 'ROUTINE'}</Text>
        <Text className="text-white text-lg font-extrabold mt-1 pr-6" numberOfLines={2}>
          {share?.title}
        </Text>
        <Text className="text-white/85 text-xs mt-1">
          {isProgram ? `${share?.routineCount} ${share?.routineCount === 1 ? 'routine' : 'routines'} · ` : ''}
          {message.mine ? 'You shared this' : 'Tap to view and save'}
        </Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

// A shared exercise
export function ExerciseCard({ message, onPress, onLongPress }: { message: ChatMessage; onPress: () => void; onLongPress: () => void }) {
  const exercise = message.exercise;
  if (!exercise) return null;
  return (
    <TouchableOpacity onPress={onPress} onLongPress={onLongPress} delayLongPress={350} activeOpacity={0.88} style={{ width: 250 }}>
      <View className="bg-th-card border border-th-line rounded-2xl overflow-hidden">
        {exercise.image ? (
          <Image source={{ uri: exercise.image }} style={{ width: '100%', height: 130, backgroundColor: C.card2 }} resizeMode="cover" />
        ) : null}
        <View className="p-3">
          <Text className="text-th-accent text-[10px] font-extrabold tracking-widest">EXERCISE</Text>
          <Text className="text-th-text text-base font-bold mt-1" numberOfLines={2}>
            {exercise.name}
          </Text>
          <Text className="text-th-muted text-xs mt-1" numberOfLines={1}>
            {[exercise.muscle, exercise.equipment].filter(Boolean).join(' · ') || 'Tap to view'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}