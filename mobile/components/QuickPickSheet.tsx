import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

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
            ? 'bg-[#719AD1] border-[#719AD1]'
            : isSuggested
              ? 'bg-[#1D3558] border-[#8CB5EC]'
              : inRange
                ? 'bg-[#1D3558] border-[#2F5185]'
                : 'bg-[#0B1422] border-[#263B55]'
        }`}
      >
        <Text className={`font-bold text-base ${isSelected ? 'text-[#0B1422]' : 'text-[#DCE6F4]'}`}>{text}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end">
        <TouchableOpacity activeOpacity={1} onPress={onClose} className="flex-1 bg-black/60" />
        <View style={{ paddingBottom: insets.bottom + 16 }} className="bg-[#142238] rounded-t-3xl px-5 pt-5 border-t border-[#263B55]">
          <View className="flex-row items-center mb-4">
            <View className="flex-1">
              <Text className="text-[#F1F5FB] text-xl font-bold" numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? <Text className="text-[#91A5C0] text-xs mt-1">{subtitle}</Text> : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color="#91A5C0" />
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
                  className={`flex-1 h-11 rounded-xl flex-row items-center justify-center gap-1 bg-[#192C46] ${start <= 0 ? 'opacity-40' : ''}`}
                >
                  <Ionicons name="chevron-back" size={16} color="#DCE6F4" />
                  <Text className="text-[#DCE6F4] font-semibold">Lighter</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setStart((s) => round2(s + 8 * step))}
                  activeOpacity={0.7}
                  className="flex-1 h-11 rounded-xl flex-row items-center justify-center gap-1 bg-[#192C46]"
                >
                  <Text className="text-[#DCE6F4] font-semibold">Heavier</Text>
                  <Ionicons name="chevron-forward" size={16} color="#DCE6F4" />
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
                <View className="w-3 h-3 rounded border border-[#8CB5EC] bg-[#1D3558] mr-1.5" />
                <Text className="text-[#91A5C0] text-xs">Last time / plan: {label(suggested)}{kind === 'weight' ? ` ${unit}` : ''}</Text>
              </View>
            ) : null}
            {kind === 'reps' && range ? (
              <View className="flex-row items-center">
                <View className="w-3 h-3 rounded border border-[#2F5185] bg-[#1D3558] mr-1.5" />
                <Text className="text-[#91A5C0] text-xs">Target {range.min}-{range.max}</Text>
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
                placeholderTextColor="#506680"
                onSubmitEditing={submitTyped}
                className="flex-1 h-12 rounded-xl bg-[#0B1422] border border-[#263B55] px-4 text-[#F1F5FB] font-bold text-base"
              />
              <TouchableOpacity onPress={submitTyped} activeOpacity={0.85} className="h-12 px-5 rounded-xl bg-[#719AD1] items-center justify-center">
                <Text className="text-[#0B1422] font-bold">Use</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setTyping(true)} activeOpacity={0.7} className="flex-row items-center justify-center gap-2 h-11 mt-3">
              <Ionicons name="keypad-outline" size={17} color="#8CB5EC" />
              <Text className="text-[#8CB5EC] font-semibold">Type a number</Text>
            </TouchableOpacity>
          )}
          {error ? <Text className="text-[#F2A0A0] text-xs mt-2">{error}</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
