import React from 'react';
import { TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { C } from '@/lib/theme';
// Round "share" button for the header of your own program or routine
export function ShareButton({ kind, id, name }: { kind: 'PROGRAM' | 'ROUTINE'; id: string; name: string }) {
  const router = useRouter();
  return (
    <TouchableOpacity
      onPress={() => router.push({ pathname: '/share', params: { kind, id, name } })}
      activeOpacity={0.8}
      className="w-10 h-10 rounded-full bg-th-card border border-th-line items-center justify-center"
    >
      <Ionicons name="share-social-outline" size={20} color={C.accent} />
    </TouchableOpacity>
  );
}