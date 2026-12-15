import React from 'react';
import { Modal, Pressable, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';

import { C } from '@/lib/theme';
export interface SheetAction {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  danger?: boolean;
}

// A bottom sheet with a list of choices (long-press menu, attach menu)
export function ActionSheet({ visible, title, actions, onClose }: { visible: boolean; title?: string; actions: SheetAction[]; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(4,8,16,0.65)', justifyContent: 'flex-end' }}>
        <Pressable className="bg-th-card border-t border-th-line rounded-t-3xl px-5 pt-3 pb-8">
          <View className="self-center w-10 h-1 rounded-full bg-th-line2 mb-3" />
          {title ? (
            <Text className="text-th-dim text-xs font-semibold mb-1" numberOfLines={1}>
              {title}
            </Text>
          ) : null}
          {actions.map((a) => (
            <TouchableOpacity
              key={a.label}
              activeOpacity={0.7}
              onPress={() => {
                onClose();
                a.onPress();
              }}
              className="flex-row items-center py-3.5"
            >
              <View className={`w-10 h-10 rounded-full items-center justify-center ${a.danger ? 'bg-th-redbg2' : 'bg-th-card2'}`}>
                <Ionicons name={a.icon} size={20} color={a.danger ? C.red : C.accent} />
              </View>
              <Text className={`ml-4 text-base font-semibold ${a.danger ? 'text-th-red' : 'text-th-text'}`}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}