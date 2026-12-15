import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { C } from '@/lib/theme';
// Back button (and an optional title and right-hand button) for the dark screens.
// onBack replaces the default "go back one screen" (used by screens with their own steps).
export function ScreenHeader({ title, right, onBack }: { title?: string; right?: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();

  return (
    <View className="flex-row items-center px-5 pt-3">
      <TouchableOpacity
        onPress={() => (onBack ? onBack() : router.back())}
        activeOpacity={0.8}
        className="w-10 h-10 rounded-full bg-th-card border border-th-line items-center justify-center"
      >
        <Ionicons name="chevron-back" size={22} color={C.text} />
      </TouchableOpacity>

      {title ? <Text className="text-th-text text-2xl font-bold ml-4 flex-1">{title}</Text> : <View className="flex-1" />}

      {right}
    </View>
  );
}