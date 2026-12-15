import React from 'react';
import { Image, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { apiBaseUrl, authHeaders } from '@/lib/api';
import { Text } from '@/components/ui/Text';

import { C } from '@/lib/theme';
// Preset avatars: a colour per key (a1..a8, shown with the user's initials)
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

// Ready-made pictures (p1..p12): a sport icon on a coloured circle
export const PICTURE_AVATARS: Record<string, { icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; bg: string }> = {
  p1: { icon: 'dumbbell', bg: '#719AD1' },
  p2: { icon: 'weight-lifter', bg: '#5BD6A0' },
  p3: { icon: 'arm-flex', bg: '#E6A15C' },
  p4: { icon: 'kettlebell', bg: '#C58AE0' },
  p5: { icon: 'run', bg: '#E57F8F' },
  p6: { icon: 'bike', bg: '#5FC4D6' },
  p7: { icon: 'swim', bg: '#4F8FE0' },
  p8: { icon: 'boxing-glove', bg: '#E25C5C' },
  p9: { icon: 'yoga', bg: '#8FCB6B' },
  p10: { icon: 'basketball', bg: '#E88A3C' },
  p11: { icon: 'soccer', bg: '#8D9BB0' },
  p12: { icon: 'trophy', bg: '#D6B24F' },
};
export const PICTURE_KEYS = Object.keys(PICTURE_AVATARS);

export const isPhotoKey = (key: string | null | undefined) => !!key && key.startsWith('photo');

// The address of a user's uploaded photo; the version in the key makes a new photo load straight away
export function photoUri(userId: string, key: string) {
  return `${apiBaseUrl()}/api/users/${userId}/avatar?v=${encodeURIComponent(key.slice(6))}`;
}

export function Avatar({
  user,
  avatarKey,
  photo,
  size = 44,
}: {
  user: { id?: string; username: string; displayName?: string | null; avatarKey?: string | null };
  avatarKey?: string | null; // overrides user.avatarKey (used by the picker preview)
  photo?: string | null; // a local picture to preview before it is uploaded
  size?: number;
}) {
  const key = avatarKey ?? user.avatarKey ?? 'a1';
  const round = { width: size, height: size, borderRadius: size / 2 };

  if (photo) return <Image source={{ uri: photo }} style={[round, { backgroundColor: C.line }]} />;

  if (isPhotoKey(key) && user.id) {
    return <ExpoImage source={{ uri: photoUri(user.id, key), headers: authHeaders() }} cachePolicy="memory-disk" style={[round, { backgroundColor: C.line }]} />;
  }

  const picture = PICTURE_AVATARS[key];
  if (picture) {
    return (
      <View style={[round, { backgroundColor: picture.bg }]} className="items-center justify-center">
        <MaterialCommunityIcons name={picture.icon} size={size * 0.56} color="#0B1422" />
      </View>
    );
  }

  const color = COLORS[key] ?? COLORS.a1;
  return (
    <View style={[round, { backgroundColor: color }]} className="items-center justify-center">
      <Text style={{ fontSize: size * 0.38, color: '#0B1422', fontWeight: '800' }}>{initialsOf(user)}</Text>
    </View>
  );
}

export function avatarColor(key: string): string {
  return COLORS[key] ?? COLORS.a1;
}