import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { C } from '@/lib/theme';
export type QuickPickKind = 'weight' | 'reps';

const WEIGHT_CHIPS = 16; // 4 rows of 4
const REPS_MAX = 30; // 5 rows of 6

const round2 = (value: number) => Math.round(value * 100) / 100;
const label = (value: number) => String(round2(value));

// Bottom sheet to pick a weight or a rep count with one tap (no keyboard).
// Weights: a window of values around the current one that can slide lighter or heavier.
// Reps: 1 to 30, with the target range marked. "Type a number" is there for anything else.
export function QuickPickSheet({
  visible,
  kind,
  title,
  subtitle,
  current,
  suggested,
  step,
  unit,
  defaultWeight,
  range,
  onPick,
  onClose,
}: {
  visible: boolean;
  kind: QuickPickKind;
  title: string;
  subtitle?: string;
  current: number | null; // what the set has now
  suggested: number | null; // last time / the plan (the grey number)
  step: number; // weight step in the user's unit (2.5 kg or 5 lb)
  unit: string; // 'kg' or 'lb'
  defaultWeight: number; // where the weight window starts when there is nothing to go on
  range?: { min: number; max: number } | null; // a rep range target
  onPick: (value: number) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [start, setStart] = useState(0); // first weight in the window
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setTyping(false);
    setText('');
    setError('');
    if (kind === 'weight') {
      const base = current ?? suggested ?? defaultWeight;
      // The current value sits on the second row
      setStart(Math.max(0, round2(Math.round(base / step) * step - 5 * step)));
    }
  }, [visible, kind, current, suggested, step, defaultWeight]);

  const pick = (value: number) => onPick(round2(value));

  const submitTyped = () => {
    const value = Number(text.trim().replace(',', '.'));
    if (kind === 'weight' ? !(value >= 0 && value <= 9999) || !/^\d+([.,]\d{1,2})?$/.test(text.trim()) : !Number.isInteger(value) || value < 1 || value > 999) {
      setError(kind === 'weight' ? 'Enter a weight like 62.5' : 'Enter a whole number of reps');
      return;
    }
    pick(value);
  };

  const weights = Array.from({ length: WEIGHT_CHIPS }, (_, i) => round2(start + i * step));
  const reps = Array.from({ length: REPS_MAX }, (_, i) => i + 1);
  const selected = current ?? null;

  const chip = (value: number, width: string, text: string) => {
    const isSelected = selected !== null && round2(selected) === round2(value);
    const isSuggested = !isSelected && suggested !== null && round2(suggested) === round2(value);
    const inRange = kind === 'reps' && range && value >= range.min && value <= range.max;
    return (
      <TouchableOpacity
        key={value}
        onPress={() => pick(value)}
        activeOpacity={0.7}
        style={{ width: width as `${number}%` }}
        className={`h-12 rounded-xl items-center justify-center border mb-2 ${
          isSelected
            ? 'bg-th-primary border-th-primary'
            : isSuggested
              ? 'bg-th-sel border-th-accent'
              : inRange
                ? 'bg-th-sel border-th-selline'
                : 'bg-th-bg border-th-line'
        }`}
      >
        <Text className={`font-bold text-base ${isSelected ? 'text-th-ink' : 'text-th-text2'}`}>{text}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end">
        <TouchableOpacity activeOpacity={1} onPress={onClose} className="flex-1 bg-black/60" />
        <View style={{ paddingBottom: insets.bottom + 16 }} className="bg-th-card rounded-t-3xl px-5 pt-5 border-t border-th-line">
          <View className="flex-row items-center mb-4">
            <View className="flex-1">
              <Text className="text-th-text text-xl font-bold" numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? <Text className="text-th-muted text-xs mt-1">{subtitle}</Text> : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={C.muted} />
            </TouchableOpacity>
          </View>

          {kind === 'weight' ? (
            <>
              <View className="flex-row flex-wrap justify-between">{weights.map((value) => chip(value, '23.5%', label(value)))}</View>
              <View className="flex-row gap-2 mt-1">
                <TouchableOpacity
                  onPress={() => setStart((s) => Math.max(0, round2(s - 8 * step)))}
                  disabled={start <= 0}
                  activeOpacity={0.7}
                  className={`flex-1 h-11 rounded-xl flex-row items-center justify-center gap-1 bg-th-card2 ${start <= 0 ? 'opacity-40' : ''}`}
                >
                  <Ionicons name="chevron-back" size={16} color={C.text2} />
                  <Text className="text-th-text2 font-semibold">Lighter</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setStart((s) => round2(s + 8 * step))}
                  activeOpacity={0.7}
                  className="flex-1 h-11 rounded-xl flex-row items-center justify-center gap-1 bg-th-card2"
                >
                  <Text className="text-th-text2 font-semibold">Heavier</Text>
                  <Ionicons name="chevron-forward" size={16} color={C.text2} />
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <View className="flex-row flex-wrap justify-between">{reps.map((value) => chip(value, '15.5%', String(value)))}</View>
          )}

          {/* Legend */}
          <View className="flex-row flex-wrap gap-x-4 gap-y-1 mt-2">
            {suggested !== null ? (
              <View className="flex-row items-center">
                <View className="w-3 h-3 rounded border border-th-accent bg-th-sel mr-1.5" />
                <Text className="text-th-muted text-xs">Last time / plan: {label(suggested)}{kind === 'weight' ? ` ${unit}` : ''}</Text>
              </View>
            ) : null}
            {kind === 'reps' && range ? (
              <View className="flex-row items-center">
                <View className="w-3 h-3 rounded border border-th-selline bg-th-sel mr-1.5" />
                <Text className="text-th-muted text-xs">Target {range.min}-{range.max}</Text>
              </View>
            ) : null}
          </View>

          {/* Anything else: type it */}
          {typing ? (
            <View className="flex-row items-center gap-2 mt-4">
              <TextInput
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  setError('');
                }}
                autoFocus
                keyboardType={kind === 'weight' ? 'decimal-pad' : 'number-pad'}
                maxLength={kind === 'weight' ? 7 : 3}
                placeholder={kind === 'weight' ? `Weight (${unit})` : 'Reps'}
                placeholderTextColor={C.faint}
                onSubmitEditing={submitTyped}
                className="flex-1 h-12 rounded-xl bg-th-bg border border-th-line px-4 text-th-text font-bold text-base"
              />
              <TouchableOpacity onPress={submitTyped} activeOpacity={0.85} className="h-12 px-5 rounded-xl bg-th-primary items-center justify-center">
                <Text className="text-th-ink font-bold">Use</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setTyping(true)} activeOpacity={0.7} className="flex-row items-center justify-center gap-2 h-11 mt-3">
              <Ionicons name="keypad-outline" size={17} color={C.accent} />
              <Text className="text-th-accent font-semibold">Type a number</Text>
            </TouchableOpacity>
          )}
          {error ? <Text className="text-th-red text-xs mt-2">{error}</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
