import React from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';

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
      <Text className="text-[#DCE6F4] text-sm font-semibold mb-2">
        {label}
        {optional ? <Text className="text-[#7186A1] font-normal">  optional</Text> : null}
      </Text>
      <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4">
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#7186A1"
          keyboardType={keyboard}
          maxLength={maxLength}
          selectionColor="#719AD1"
          className="flex-1 h-14 text-[#F1F5FB] text-base"
        />
        {suffix ? <Text className="text-[#7186A1] font-semibold ml-2">{suffix}</Text> : null}
      </View>
    </View>
  );
}