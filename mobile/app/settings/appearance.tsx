import React from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui/Text';
import { ScreenHeader } from '@/components/ScreenHeader';
import palette from '@/constants/palette.json';
import { C, useTheme, type Mode } from '@/lib/theme';

// Light or dark mode. Saved on this phone.

// A tiny picture of a screen in a mode, drawn with that mode's colours
function Preview({ mode }: { mode: Mode }) {
  const i = mode === 'dark' ? 0 : 1;
  const t = palette.tokens;
  return (
    <View style={{ backgroundColor: t.bg[i], borderRadius: 12, padding: 10, height: 112 }}>
      <View style={{ height: 8, width: '55%', borderRadius: 4, backgroundColor: t.text[i] }} />
      <View style={{ marginTop: 10, borderRadius: 8, padding: 8, backgroundColor: t.card[i], borderWidth: 1, borderColor: t.line[i] }}>
        <View style={{ height: 6, width: '70%', borderRadius: 3, backgroundColor: t.text2[i] }} />
        <View style={{ height: 5, width: '45%', borderRadius: 3, marginTop: 6, backgroundColor: t.muted[i] }} />
        <View style={{ height: 16, borderRadius: 5, marginTop: 8, backgroundColor: t.primary[i] }} />
      </View>
    </View>
  );
}

function ModeOption({ mode, on, onPress }: { mode: Mode; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      className={`flex-1 rounded-2xl p-2 border-2 ${on ? 'border-th-primary bg-th-sel' : 'border-th-line bg-th-card'}`}
    >
      <Preview mode={mode} />
      <View className="flex-row items-center justify-center mt-2 mb-1" style={{ gap: 6 }}>
        <Ionicons name={on ? 'checkmark-circle' : mode === 'dark' ? 'moon-outline' : 'sunny-outline'} size={18} color={on ? C.primary : C.muted} />
        <Text className={`font-bold ${on ? 'text-th-text' : 'text-th-muted'}`}>{mode === 'dark' ? 'Dark' : 'Light'}</Text>
      </View>
    </TouchableOpacity>
  );
}

export default function Appearance() {
  const mode = useTheme((state) => state.mode);
  const setMode = useTheme((state) => state.setMode);

  return (
    <SafeAreaView className="flex-1 bg-th-bg" edges={['top']}>
      <ScreenHeader title="Appearance" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }}>
        <Text className="text-th-muted text-xs font-bold tracking-widest mt-6 mb-2 ml-1">THEME</Text>
        <View className="flex-row" style={{ gap: 12 }}>
          <ModeOption mode="dark" on={mode === 'dark'} onPress={() => setMode('dark')} />
          <ModeOption mode="light" on={mode === 'light'} onPress={() => setMode('light')} />
        </View>

        <Text className="text-th-dim text-xs mt-3 ml-1">Dark is the default. Your choice is saved on this phone.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
