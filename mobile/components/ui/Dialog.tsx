import React, { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, TouchableOpacity, View, type AlertButton } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { create } from 'zustand';
import { Text } from '@/components/ui/Text';

import { C } from '@/lib/theme';
// Repsy's own message boxes and short notices, in place of the phone's plain white alert box.
// showAlert takes the same arguments as React Native's Alert.alert, so any alert can be swapped for it.
// showToast shows a short message at the top of the screen that disappears by itself.

type DialogState = { title: string; message?: string; buttons: AlertButton[] } | null;
type ToastState = { id: number; text: string; kind: 'success' | 'error' | 'info' } | null;

const useDialogStore = create<{ dialog: DialogState; toast: ToastState }>(() => ({ dialog: null, toast: null }));

export function showAlert(title: string, message?: string, buttons?: AlertButton[]) {
  useDialogStore.setState({ dialog: { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] } });
}

let toastId = 0;
export function showToast(text: string, kind: 'success' | 'error' | 'info' = 'success') {
  useDialogStore.setState({ toast: { id: ++toastId, text, kind } });
}

const toastIcon = (kind: 'success' | 'error' | 'info') =>
  ({ success: ['checkmark-circle', C.green], error: ['alert-circle', C.red], info: ['information-circle', C.accent] } as const)[kind];

function Toast() {
  const toast = useDialogStore((s) => s.toast);
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-120)).current;

  useEffect(() => {
    if (!toast) return;
    Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    const timer = setTimeout(() => {
      Animated.timing(y, { toValue: -120, duration: 220, useNativeDriver: true }).start(() => {
        if (useDialogStore.getState().toast?.id === toast.id) useDialogStore.setState({ toast: null });
      });
    }, 2200);
    return () => clearTimeout(timer);
  }, [toast, y]);

  if (!toast) return null;
  const [icon, color] = toastIcon(toast.kind);
  return (
    <Animated.View
      pointerEvents="box-none"
      style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, transform: [{ translateY: y }], zIndex: 1000, elevation: 20 }}
    >
      <Pressable
        onPress={() => useDialogStore.setState({ toast: null })}
        className="flex-row items-center bg-th-card2 border border-th-line3 rounded-2xl px-4 py-3"
        style={{ shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}
      >
        <Ionicons name={icon} size={22} color={color} />
        <Text className="text-th-text font-semibold flex-1 ml-3" numberOfLines={2}>
          {toast.text}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function Dialog() {
  const dialog = useDialogStore((s) => s.dialog);
  if (!dialog) return null;

  const close = (button?: AlertButton) => {
    useDialogStore.setState({ dialog: null });
    button?.onPress?.();
  };
  const cancel = dialog.buttons.find((b) => b.style === 'cancel');
  // Two buttons sit side by side (cancel on the left); more than two are stacked.
  const ordered = [...dialog.buttons.filter((b) => b.style === 'cancel'), ...dialog.buttons.filter((b) => b.style !== 'cancel')];
  const row = ordered.length <= 2;
  const danger = dialog.buttons.some((b) => b.style === 'destructive');

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={() => close(cancel)}>
      <Pressable onPress={() => (cancel || dialog.buttons.length === 1 ? close(cancel ?? dialog.buttons[0]) : null)} className="flex-1 bg-black/60 items-center justify-center px-8">
        <Pressable className="w-full bg-th-card border border-th-line rounded-3xl p-6">
          <View className={`w-12 h-12 rounded-full items-center justify-center mb-4 ${danger ? 'bg-th-red/15' : 'bg-th-primary/20'}`}>
            <Ionicons name={danger ? 'warning-outline' : 'information-circle-outline'} size={26} color={danger ? C.red : C.accent} />
          </View>
          <Text className="text-th-text text-xl font-bold">{dialog.title}</Text>
          {dialog.message ? <Text className="text-th-text2 mt-2 leading-5">{dialog.message}</Text> : null}
          <View className={`mt-6 ${row ? 'flex-row' : ''}`} style={{ gap: 10 }}>
            {ordered.map((b, i) => {
              const style =
                b.style === 'destructive'
                  ? 'bg-[#E25C5C]'
                  : b.style === 'cancel'
                    ? 'bg-th-card2 border border-th-line'
                    : 'bg-th-primary';
              const text = b.style === 'cancel' ? 'text-th-text2' : b.style === 'destructive' ? 'text-white' : 'text-th-ink';
              return (
                <TouchableOpacity key={i} onPress={() => close(b)} activeOpacity={0.85} className={`${row ? 'flex-1' : ''} py-3.5 rounded-2xl items-center ${style}`}>
                  <Text className={`font-bold ${text}`}>{b.text ?? 'OK'}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function DialogHost() {
  return (
    <>
      <Dialog />
      <Toast />
    </>
  );
}
