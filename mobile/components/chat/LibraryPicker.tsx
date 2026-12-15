import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Ionicons } from '@expo/vector-icons';
import { ProgramService, RoutineService } from '@/services/programService';

import { C } from '@/lib/theme';
type Item = { id: string; name: string; hint: string };

// Choose one of your own programs or routines to send in a chat
export function LibraryPicker({ kind, onPick, onClose }: { kind: 'PROGRAM' | 'ROUTINE' | null; onPick: (kind: 'PROGRAM' | 'ROUTINE', item: Item) => void; onClose: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);

  useEffect(() => {
    if (!kind) return;
    setItems(null);
    const load =
      kind === 'PROGRAM'
        ? ProgramService.list().then((r) => r.mine.map((p) => ({ id: p.id, name: p.name, hint: `${p.routineCount} ${p.routineCount === 1 ? 'routine' : 'routines'}` })))
        : RoutineService.list().then((r) => r.map((x) => ({ id: x.id, name: x.name, hint: `${x.exerciseCount} ${x.exerciseCount === 1 ? 'exercise' : 'exercises'}` })));
    load.then(setItems).catch(() => setItems([]));
  }, [kind]);

  return (
    <Modal visible={kind !== null} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(4,8,16,0.65)', justifyContent: 'flex-end' }}>
        <Pressable className="bg-th-bg border-t border-th-line rounded-t-3xl pt-4" style={{ maxHeight: '70%' }}>
          <View className="flex-row items-center px-5 pb-3">
            <Text className="text-th-text text-xl font-bold flex-1">{kind === 'PROGRAM' ? 'Send a program' : 'Send a routine'}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={C.muted} />
            </TouchableOpacity>
          </View>
          {items === null ? (
            <ActivityIndicator color={C.accent} style={{ margin: 30 }} />
          ) : items.length === 0 ? (
            <Text className="text-th-muted text-center px-8 py-10">
              {kind === 'PROGRAM' ? 'You have no programs of your own yet.' : 'You have no standalone routines yet.'}
            </Text>
          ) : (
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}>
              {items.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.8}
                  onPress={() => kind && onPick(kind, item)}
                  className="flex-row items-center bg-th-card border border-th-line rounded-2xl p-4 mb-2"
                >
                  <View className="flex-1">
                    <Text className="text-th-text font-bold text-base" numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text className="text-th-muted text-xs mt-0.5">{item.hint}</Text>
                  </View>
                  <Ionicons name="send" size={18} color={C.accent} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}