import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui/Text';
import { showToast } from '@/components/ui/Dialog';
import { ProgramService, RoutineService } from '@/services/programService';
import type { ProgramSummary, RoutineSummary } from '@/services/types/program';
import { ApiError } from '@/lib/api';

import { C } from '@/lib/theme';
// Two sheets that make routines reusable anywhere:
// CopyRoutineSheet copies one routine into My routines or into any of the user's programs;
// AddExistingRoutineSheet copies a routine the user already has into the program they are looking at.
// A copy is made each time, so changing it never changes the original.

function Sheet({ visible, title, subtitle, onClose, children }: { visible: boolean; title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end">
        <TouchableOpacity activeOpacity={1} onPress={onClose} className="flex-1 bg-black/60" />
        <View className="bg-th-card rounded-t-3xl border-t border-th-line px-5 pt-5 pb-8" style={{ maxHeight: '75%' }}>
          <View className="flex-row items-start mb-4">
            <View className="flex-1 pr-3">
              <Text className="text-th-text text-xl font-bold">{title}</Text>
              {subtitle ? <Text className="text-th-muted text-xs mt-1">{subtitle}</Text> : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={C.muted} />
            </TouchableOpacity>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

function Row({ icon, title, hint, onPress, disabled }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; hint?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} activeOpacity={0.85} className={`flex-row items-center bg-th-card2 border border-th-line rounded-2xl p-3 mb-2 ${disabled ? 'opacity-50' : ''}`}>
      <View className="w-10 h-10 rounded-xl bg-th-line items-center justify-center">
        <Ionicons name={icon} size={19} color={C.accent} />
      </View>
      <View className="flex-1 ml-3">
        <Text className="text-th-text font-semibold" numberOfLines={1}>{title}</Text>
        {hint ? <Text className="text-th-muted text-xs mt-0.5" numberOfLines={1}>{hint}</Text> : null}
      </View>
      <Ionicons name="add-circle-outline" size={22} color={C.accent} />
    </TouchableOpacity>
  );
}

export function CopyRoutineSheet({
  visible,
  routineId,
  routineName,
  onClose,
  onCopied,
}: {
  visible: boolean;
  routineId: string;
  routineName: string;
  onClose: () => void;
  onCopied?: (copyId: string) => void;
}) {
  const [programs, setPrograms] = useState<ProgramSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setError('');
    ProgramService.list()
      .then((data) => setPrograms(data.mine))
      .catch(() => setPrograms([]));
  }, [visible]);

  const copyTo = async (programId: string | null, label: string) => {
    setBusy(true);
    setError('');
    try {
      const copy = await RoutineService.copy(routineId, programId ?? undefined);
      showToast(`"${routineName}" copied to ${label}`);
      onClose();
      onCopied?.(copy.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not copy the routine');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} title="Copy routine to..." subtitle={`A copy of "${routineName}" is made, so the original stays as it is.`} onClose={onClose}>
      <ScrollView>
        <Row icon="list-outline" title="My routines" hint="On its own, outside any program" disabled={busy} onPress={() => copyTo(null, 'My routines')} />
        {programs === null ? <ActivityIndicator color={C.accent} className="my-4" /> : null}
        {programs && programs.length > 0 ? <Text className="text-th-muted text-xs font-bold tracking-widest mt-3 mb-2">MY PROGRAMS</Text> : null}
        {programs?.map((p) => (
          <Row key={p.id} icon="albums-outline" title={p.name} hint={`${p.routineCount} ${p.routineCount === 1 ? 'routine' : 'routines'}`} disabled={busy} onPress={() => copyTo(p.id, p.name)} />
        ))}
        {error ? <Text className="text-th-red mt-2">{error}</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

type AnyRoutine = RoutineSummary & { program?: { id: string; name: string } | null };

export function AddExistingRoutineSheet({
  visible,
  programId,
  programName,
  onClose,
  onAdded,
}: {
  visible: boolean;
  programId: string;
  programName: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [routines, setRoutines] = useState<AnyRoutine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setError('');
    setRoutines(null);
    RoutineService.listAll()
      .then((all) => setRoutines(all.filter((r) => r.program?.id !== programId)))
      .catch(() => setRoutines([]));
  }, [visible, programId]);

  const add = async (routine: AnyRoutine) => {
    setBusy(true);
    setError('');
    try {
      await RoutineService.copy(routine.id, programId);
      showToast(`"${routine.name}" added to ${programName}`);
      onClose();
      onAdded();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not add the routine');
    } finally {
      setBusy(false);
    }
  };

  // My routines first, then the routines of each other program
  const groups: { title: string; items: AnyRoutine[] }[] = [];
  for (const r of routines ?? []) {
    const title = r.program ? r.program.name : 'My routines';
    const group = groups.find((g) => g.title === title) ?? groups[groups.push({ title, items: [] }) - 1];
    group.items.push(r);
  }
  groups.sort((a, b) => (a.title === 'My routines' ? -1 : b.title === 'My routines' ? 1 : 0));

  return (
    <Sheet visible={visible} title="Add an existing routine" subtitle={`Pick a routine you already have. A copy is added to "${programName}".`} onClose={onClose}>
      <ScrollView>
        {routines === null ? <ActivityIndicator color={C.accent} className="my-4" /> : null}
        {routines && routines.length === 0 ? <Text className="text-th-muted my-4">You have no other routines yet.</Text> : null}
        {groups.map((g) => (
          <View key={g.title}>
            <Text className="text-th-muted text-xs font-bold tracking-widest mt-2 mb-2">{g.title.toUpperCase()}</Text>
            {g.items.map((r) => (
              <Row key={r.id} icon="barbell-outline" title={r.name} hint={`${r.exerciseCount} ${r.exerciseCount === 1 ? 'exercise' : 'exercises'}`} disabled={busy} onPress={() => add(r)} />
            ))}
          </View>
        ))}
        {error ? <Text className="text-th-red mt-2">{error}</Text> : null}
      </ScrollView>
    </Sheet>
  );
}
