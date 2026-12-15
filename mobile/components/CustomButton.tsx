
import React from 'react';
import { View, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Text } from '@/components/ui/Text';
import { CustomButtonProps } from '@/type';
import clsx from 'clsx';

import { C } from '@/lib/theme';
const CustomButton = ({
  onPress,
  title = 'Continue',
  style,
  textStyle,
  leftIcon,
  isLoading = false,
}: CustomButtonProps) => {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isLoading}
      activeOpacity={0.85}
      className={clsx(
        'h-14 bg-th-primary rounded-2xl items-center justify-center',
        isLoading && 'opacity-60',
        style
      )}
    >
      {isLoading ? (
        <ActivityIndicator color={C.ink} />
      ) : (
        <View className="flex-row items-center gap-2">
          {leftIcon}

          <Text
            className={clsx(
              'text-th-ink font-bold text-base',
              textStyle
            )}
          >
            {title}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

export default CustomButton;
