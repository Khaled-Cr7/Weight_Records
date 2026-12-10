import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { FoodRow } from '@/components/nutrition/FoodRow';
import { FoodService } from '@/services/foodService';
import { ApiError } from '@/lib/api';
import type { AnyFood } from '@/services/types/nutrition';

// A bottom sheet to pick a different food: the other matches first, or search for anything
export function ChangeFoodSheet({
  visible,
  title,
  alternatives,
  initialQuery,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  alternatives: AnyFood[];
  initialQuery?: string;
  onPick: (food: AnyFood) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AnyFood[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);

  useEffect(() => {
    if (visible) setQuery(initialQuery ?? '');
  }, [visible, initialQuery]);

  const q = query.trim();
  useEffect(() => {
    if (!visible || q.length < 2) {
      request.current++;
      setResults([]);
      setSearching(false);
      setError('');
      return;
    }
    const id = ++request.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const result = await FoodService.search(q);
        if (id !== request.current) return;
        setResults([...result.custom, ...result.foods]);
        setError('');
      } catch (e) {
        if (id !== request.current) return;
        setError(e instanceof ApiError ? e.message : 'Could not search');
      } finally {
        if (id === request.current) setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [q, visible]);

  const showSearch = q.length >= 2;
  const list = showSearch ? results : alternatives;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-black/60 justify-end">
        <TouchableOpacity className="flex-1" activeOpacity={1} onPress={onClose} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View className="bg-[#0B1422] border-t border-[#263B55] rounded-t-3xl px-5 pt-4" style={{ maxHeight: 560, minHeight: 380 }}>
            <View className="flex-row items-center mb-3">
              <Text className="text-[#F1F5FB] text-lg font-bold flex-1" numberOfLines={1}>
                {title}
              </Text>
              <TouchableOpacity onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={24} color="#91A5C0" />
              </TouchableOpacity>
            </View>
            <View className="flex-row items-center bg-[#142238] border border-[#263B55] rounded-2xl px-4 mb-3">
              <Ionicons name="search" size={18} color="#7186A1" />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search for another food"
                placeholderTextColor="#7186A1"
                selectionColor="#719AD1"
                autoCorrect={false}
                className="flex-1 h-12 ml-3 text-[#F1F5FB] text-base"
              />
              {query ? (
                <TouchableOpacity onPress={() => setQuery('')} hitSlop={10}>
                  <Ionicons name="close-circle" size={18} color="#7186A1" />
                </TouchableOpacity>
              ) : null}
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
              {!showSearch && alternatives.length > 0 ? <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mb-2">OTHER MATCHES</Text> : null}
              {error ? <Text className="text-[#F2A0A0] text-center mb-3">{error}</Text> : null}
              {searching && list.length === 0 ? <ActivityIndicator color="#8CB5EC" className="mt-6" /> : null}
              {list.map((f) => (
                <FoodRow key={`${f.kind}-${f.id}`} food={f} onPress={() => onPick(f)} />
              ))}
              {!searching && list.length === 0 && !error ? (
                <Text className="text-[#7186A1] text-center mt-6">{showSearch ? `No foods found for "${q}".` : 'Type to search for a food.'}</Text>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}