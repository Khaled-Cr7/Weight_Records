import React from 'react';
import { TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

// Round "share" button for the header of your own program or routine
export function ShareButton({ kind, id, name }: { kind: 'PROGRAM' | 'ROUTINE'; id: string; name: string }) {
  const router = useRouter();
  return (
    <TouchableOpacity
      onPress={() => router.push({ pathname: '/share', params: { kind, id, name } })}
      activeOpacity={0.8}
      className="w-10 h-10 rounded-full bg-[#142238] border border-[#263B55] items-center justify-center"
    >
      <Ionicons name="share-social-outline" size={20} color="#8CB5EC" />
    </TouchableOpacity>
  );
}