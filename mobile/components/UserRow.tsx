import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useRouter } from 'expo-router';
import { Avatar } from './Avatar';
import type { PublicUser } from '@/services/types/social';

// One person in a list. Tap opens their profile; `right` holds action buttons.
export function UserRow({
  user,
  subtitle,
  right,
}: {
  user: PublicUser;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  const router = useRouter();

  return (
    <View className="flex-row items-center bg-th-card border border-th-line rounded-2xl p-3 mb-2">
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => router.push({ pathname: '/users/[id]', params: { id: user.id } })}
        className="flex-row items-center flex-1"
      >
        <Avatar user={user} size={46} />
        <View className="ml-3 flex-1">
          <Text className="text-th-text font-bold text-base" numberOfLines={1}>
            {user.displayName || user.username}
          </Text>
          <Text className="text-th-muted text-xs mt-0.5" numberOfLines={1}>
            {subtitle ?? `@${user.username}`}
          </Text>
        </View>
      </TouchableOpacity>
      {right}
    </View>
  );
}

export function SmallButton({
  label,
  onPress,
  tone = 'primary',
  disabled,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'ghost';
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      className={`px-4 py-2 rounded-full ml-2 ${tone === 'primary' ? 'bg-th-primary' : 'bg-th-card2 border border-th-line2'} ${disabled ? 'opacity-50' : ''}`}
    >
      <Text className={`font-bold text-sm ${tone === 'primary' ? 'text-th-ink' : 'text-th-text2'}`}>{label}</Text>
    </TouchableOpacity>
  );
}