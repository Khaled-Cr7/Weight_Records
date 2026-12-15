import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { formatClock } from '@/lib/workoutFormat';

import { C } from '@/lib/theme';
const PRESETS = [30, 60, 90, 120, 180, 300];

// Bottom sheet to pick a number of seconds with big -15 / +15 buttons and quick presets
export function DurationSheet({
  visible,
  title,
  subtitle,
  initial,
  max = 1800,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  initial: number;
  max?: number;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: (seconds: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const [seconds, setSeconds] = useState(initial);

  useEffect(() => {
    if (visible) setSeconds(initial);
  }, [visible, initial]);

  const change = (delta: number) => setSeconds((current) => Math.min(max, Math.max(0, current + delta)));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end">
        <TouchableOpacity activeOpacity={1} onPress={onClose} className="flex-1 bg-black/60" />
        <View style={{ paddingBottom: insets.bottom + 20 }} className="bg-th-card rounded-t-3xl px-5 pt-5 border-t border-th-line">
          <View className="flex-row items-center">
            <View className="flex-1">
              <Text className="text-th-text text-xl font-bold">{title}</Text>
              {subtitle ? <Text className="text-th-muted text-xs mt-1">{subtitle}</Text> : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={C.muted} />
            </TouchableOpacity>
          </View>

          <View className="flex-row items-center justify-between mt-5">
            <TouchableOpacity
              onPress={() => change(-15)}
              activeOpacity={0.7}
              className="w-20 h-16 rounded-2xl bg-th-card2 border border-th-line items-center justify-center"
            >
              <Text className="text-th-text2 text-lg font-bold">-15s</Text>
            </TouchableOpacity>

            <Text className="text-th-text text-4xl font-bold">{formatClock(seconds)}</Text>

            <TouchableOpacity
              onPress={() => change(15)}
              activeOpacity={0.7}
              className="w-20 h-16 rounded-2xl bg-th-card2 border border-th-line items-center justify-center"
            >
              <Text className="text-th-text2 text-lg font-bold">+15s</Text>
            </TouchableOpacity>
          </View>

          <View className="flex-row flex-wrap gap-2 mt-5">
            {PRESETS.filter((value) => value <= max).map((value) => (
              <TouchableOpacity
                key={value}
                onPress={() => setSeconds(value)}
                activeOpacity={0.7}
                className={`h-10 px-4 rounded-xl items-center justify-center border ${
                  seconds === value ? 'bg-th-sel border-th-selline' : 'bg-th-bg border-th-line'
                }`}
              >
                <Text className={`font-semibold ${seconds === value ? 'text-th-accent' : 'text-th-muted'}`}>{formatClock(value)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            onPress={() => onConfirm(seconds)}
            activeOpacity={0.85}
            className="bg-th-primary h-14 rounded-2xl items-center justify-center mt-6"
          >
            <Text className="text-th-ink font-bold text-base">{confirmLabel}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}