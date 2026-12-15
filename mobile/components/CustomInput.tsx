
import React, { useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { CustomInputProps } from '@/type';

import { C } from '@/lib/theme';
const CustomInput = ({
  placeholder = 'Enter text',
  value,
  onChangeText,
  label,
  secureTextEntery = false,
  keyboardType = 'default',
}: CustomInputProps) => {
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <View className="w-full gap-2">
      <Text className="text-th-text2 text-sm font-semibold">
        {label}
      </Text>

      <View
        className={`flex-row items-center rounded-2xl border px-4 bg-th-card ${
          isFocused
            ? 'border-th-primary'
            : 'border-th-line'
        }`}
      >
        <TextInput
          className="flex-1 h-14 text-th-text text-base"
          placeholder={placeholder}
          placeholderTextColor={C.dim}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={secureTextEntery && !showPassword}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          selectionColor={C.primary}
        />

        {secureTextEntery && (
          <TouchableOpacity
            onPress={() => setShowPassword(!showPassword)}
            className="p-2"
            accessibilityRole="button"
            accessibilityLabel={
              showPassword ? 'Hide password' : 'Show password'
            }
          >
            <Ionicons
              name={showPassword ? 'eye-off-outline' : 'eye-outline'}
              size={21}
              color={C.muted}
            />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

export default CustomInput;
