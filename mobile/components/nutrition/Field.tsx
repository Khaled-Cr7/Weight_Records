import React from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';

import { C } from '@/lib/theme';
// A labelled text box for the nutrition forms (optional unit shown on the right)
export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  suffix,
  keyboard = 'default',
  maxLength,
  optional,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  suffix?: string;
  keyboard?: 'default' | 'number-pad' | 'decimal-pad';
  maxLength?: number;
  optional?: boolean;
}) {
  return (
    <View className="mb-4">
      <Text className="text-th-text2 text-sm font-semibold mb-2">
        {label}
        {optional ? <Text className="text-th-dim font-normal">  optional</Text> : null}
      </Text>
      <View className="flex-row items-center bg-th-card border border-th-line rounded-2xl px-4">
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.dim}
          keyboardType={keyboard}
          maxLength={maxLength}
          selectionColor={C.primary}
          className="flex-1 h-14 text-th-text text-base"
        />
        {suffix ? <Text className="text-th-dim font-semibold ml-2">{suffix}</Text> : null}
      </View>
    </View>
  );
}