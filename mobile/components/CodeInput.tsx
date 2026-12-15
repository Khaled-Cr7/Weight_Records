import React, { useState } from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';

import { C } from '@/lib/theme';
// Six boxes for a code. One invisible input sits on top, so typing, pasting and SMS/email autofill all work.
export function CodeInput({
  value,
  onChange,
  length = 6,
  autoFocus = false,
}: {
  value: string;
  onChange: (code: string) => void;
  length?: number;
  autoFocus?: boolean;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={{ height: 64 }}>
      <View className="flex-row justify-between" style={{ height: 64 }} pointerEvents="none">
        {Array.from({ length }).map((_, index) => {
          const active = focused && index === Math.min(value.length, length - 1);
          return (
            <View
              key={index}
              style={{ width: `${100 / length - 2}%`, borderColor: active ? C.primary : value[index] ? C.line2 : C.line }}
              className="h-16 rounded-2xl border-2 bg-th-card items-center justify-center"
            >
              <Text className="text-th-text text-2xl font-bold">{value[index] ?? ''}</Text>
            </View>
          );
        })}
      </View>

      <TextInput
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        maxLength={length}
        autoFocus={autoFocus}
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        caretHidden
        selectionColor="transparent"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent' }}
      />
    </View>
  );
}