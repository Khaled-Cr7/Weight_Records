import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';

import { C } from '@/lib/theme';
// A number box with a big minus and plus button on each side (easy to hit with sweaty hands).
// With onPressValue the middle is a button (opens a quick-pick grid) instead of a keyboard box.
export function StepperInput({
  value,
  placeholder,
  onChangeText,
  onBlur,
  onMinus,
  onPlus,
  decimal = false,
  maxLength = 6,
  height = 48,
  onPressValue,
}: {
  value: string;
  placeholder?: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  onMinus: () => void;
  onPlus: () => void;
  decimal?: boolean;
  maxLength?: number;
  height?: number;
  onPressValue?: () => void;
}) {
  return (
    <View
      style={{ height }}
      className="flex-row items-center bg-th-bg border border-th-line rounded-2xl overflow-hidden"
    >
      <TouchableOpacity onPress={onMinus} activeOpacity={0.6} style={{ width: 38 }} className="h-full items-center justify-center bg-th-card2">
        <Ionicons name="remove" size={20} color={C.text2} />
      </TouchableOpacity>

      {onPressValue ? (
        <TouchableOpacity onPress={onPressValue} activeOpacity={0.6} className="flex-1 h-full items-center justify-center">
          <Text style={{ fontSize: 17 }} className={`font-bold ${value ? 'text-th-text' : 'text-th-faint'}`} numberOfLines={1}>
            {value || placeholder || ''}
          </Text>
        </TouchableOpacity>
      ) : (
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={C.faint}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        maxLength={maxLength}
        selectTextOnFocus
        className="flex-1 text-th-text font-bold"
        style={{ padding: 0, textAlign: 'center', fontSize: 17, height: '100%' }}
      />
      )}

      <TouchableOpacity onPress={onPlus} activeOpacity={0.6} style={{ width: 38 }} className="h-full items-center justify-center bg-th-card2">
        <Ionicons name="add" size={20} color={C.text2} />
      </TouchableOpacity>
    </View>
  );
}