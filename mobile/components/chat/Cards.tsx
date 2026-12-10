import React from 'react';
import { Image, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { ChatMessage } from '@/services/types/message';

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
        <View style={{ position: 'absolute', right: -8, bottom: -14, opacity: 0.18 }}>
          <Ionicons name={isProgram ? 'albums' : 'barbell'} size={90} color="#FFFFFF" />
        </View>
        <Text className="text-white/80 text-[10px] font-extrabold tracking-widest">{isProgram ? 'PROGRAM' : 'ROUTINE'}</Text>
        <Text className="text-white text-lg font-extrabold mt-1" numberOfLines={2}>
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
      <View className="bg-[#142238] border border-[#263B55] rounded-2xl overflow-hidden">
        {exercise.image ? (
          <Image source={{ uri: exercise.image }} style={{ width: '100%', height: 130, backgroundColor: '#192C46' }} resizeMode="cover" />
        ) : null}
        <View className="p-3">
          <Text className="text-[#8CB5EC] text-[10px] font-extrabold tracking-widest">EXERCISE</Text>
          <Text className="text-[#F1F5FB] text-base font-bold mt-1" numberOfLines={2}>
            {exercise.name}
          </Text>
          <Text className="text-[#91A5C0] text-xs mt-1" numberOfLines={1}>
            {[exercise.muscle, exercise.equipment].filter(Boolean).join(' · ') || 'Tap to view'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}