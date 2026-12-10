import React from 'react';
import { Alert, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';

// Google sign-in is planned but not available yet, so the button only explains that
export function GoogleButton({ label = 'Continue with Google' }: { label?: string }) {
  return (
    <TouchableOpacity
      onPress={() => Alert.alert('Coming soon', 'Signing in with Google is not available yet. For now, please use your email and password.')}
      activeOpacity={0.8}
      className="h-14 rounded-2xl border border-[#344C66] bg-[#142238] flex-row items-center justify-center gap-3"
    >
      <Ionicons name="logo-google" size={20} color="#F1F5FB" />
      <Text className="text-[#F1F5FB] font-semibold text-base">{label}</Text>
      <View className="bg-[#1D3558] border border-[#2F5185] rounded-md px-2 py-0.5">
        <Text className="text-[#8CB5EC] text-[10px] font-bold tracking-widest">SOON</Text>
      </View>
    </TouchableOpacity>
  );
}