import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';

// Preset avatars: a colour per key (the server accepts a1..a8)
export const AVATAR_KEYS = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'] as const;

const COLORS: Record<string, string> = {
  a1: '#719AD1',
  a2: '#5BD6A0',
  a3: '#E6A15C',
  a4: '#C58AE0',
  a5: '#E57F8F',
  a6: '#5FC4D6',
  a7: '#D6C65F',
  a8: '#8D9BB0',
};

export function initialsOf(user: { username: string; displayName?: string | null }): string {
  const name = (user.displayName || user.username).trim();
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
  return letters.toUpperCase();
}

export function Avatar({
  user,
  avatarKey,
  size = 44,
}: {
  user: { username: string; displayName?: string | null; avatarKey?: string | null };
  avatarKey?: string | null; // overrides user.avatarKey (used by the picker preview)
  size?: number;
}) {
  const key = avatarKey ?? user.avatarKey ?? 'a1';
  const color = COLORS[key] ?? COLORS.a1;

  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }}
      className="items-center justify-center"
    >
      <Text style={{ fontSize: size * 0.38, color: '#0B1422', fontWeight: '800' }}>{initialsOf(user)}</Text>
    </View>
  );
}

export function avatarColor(key: string): string {
  return COLORS[key] ?? COLORS.a1;
}