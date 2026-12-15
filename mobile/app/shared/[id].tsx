import React, { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { ShareService } from '@/services/shareService';
import type { SharedExercise, SharedSet, SharePreview } from '@/services/types/share';
import { ApiError } from '@/lib/api';
import { formatWeight } from '@/lib/units';

import { showAlert, showToast } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
function setText(set: SharedSet): string {
  const reps = set.repMode === 'RANGE' ? `${set.targetRepsMin}-${set.targetRepsMax}` : `${set.targetReps}`;
  return set.targetWeightKg ? `${formatWeight(set.targetWeightKg)} x ${reps}` : `${reps} reps`;
}

function exerciseLine(exercise: SharedExercise): string {
  const n = exercise.sets.length;
  const first = exercise.sets.find((s) => s.setType === 'NORMAL') ?? exercise.sets[0];
  return `${n} ${n === 1 ? 'set' : 'sets'}${first ? ` · ${setText(first)}` : ''}`;
}

// Look at something a friend shared, then add it to your library
export default function SharedPreview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [share, setShare] = useState<SharePreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ kind: 'PROGRAM' | 'ROUTINE'; id: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      ShareService.get(String(id))
        .then(setShare)
        .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load this'));
    }, [id])
  );

  if (!share) {
    return (
      <SafeAreaView className="flex-1 bg-th-bg">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center px-8">
          {error ? <Text className="text-th-red text-center">{error}</Text> : <ActivityIndicator color={C.accent} />}
        </View>
      </SafeAreaView>
    );
  }

  const { content } = share;
  const saved = share.saved || created !== null;

  const save = async () => {
    setBusy(true);
    try {
      const result = await ShareService.save(share.id);
      setCreated(result);
      setShare({ ...share, saved: true });
      showToast('Added to your library');
    } catch (e) {
      showAlert('Could not add it', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const open = () => {
    if (!created) return;
    if (created.kind === 'PROGRAM') router.push({ pathname: '/programs/[id]', params: { id: created.id } } as any);
    else router.push({ pathname: '/routines/[id]', params: { id: created.id } } as any);
  };

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader />
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }}>
        {share.sender ? (
          <View className="flex-row items-center mb-5">
            <Avatar user={share.sender} size={36} />
            <Text className="text-th-muted ml-3 flex-1">
              {share.isMine ? 'You shared this' : `${share.sender.displayName || share.sender.username} shared this with you`}
            </Text>
          </View>
        ) : null}

        <Text className="text-th-muted text-xs font-bold tracking-widest">{share.kind === 'PROGRAM' ? 'PROGRAM' : 'ROUTINE'}</Text>
        <Text className="text-th-text text-3xl font-bold mt-1">{content.name}</Text>
        {content.description ? <Text className="text-th-text2 mt-2">{content.description}</Text> : null}
        <Text className="text-th-dim text-xs mt-2">A copy from {new Date(share.createdAt).toLocaleDateString()}. Later changes by the sender don't affect it.</Text>

        {content.routines.map((routine, index) => (
          <View key={index} className="mt-6">
            {share.kind === 'PROGRAM' ? <Text className="text-th-text text-lg font-bold mb-2">{routine.name}</Text> : null}
            {routine.exercises.length === 0 ? <Text className="text-th-muted">No exercises.</Text> : null}
            {routine.exercises.map((exercise, i) => (
              <View key={i} className="bg-th-card border border-th-line rounded-2xl p-3 mb-2">
                <Text className="text-th-text font-semibold">{exercise.name}</Text>
                <Text className="text-th-muted text-xs mt-1">{exerciseLine(exercise)}</Text>
              </View>
            ))}
          </View>
        ))}

        {!share.isMine ? (
          <View className="mt-6">
            {saved ? (
              <View className="flex-row items-center justify-center mb-3" style={{ gap: 6 }}>
                <Ionicons name="checkmark-circle" size={18} color={C.green} />
                <Text className="text-th-green font-semibold">{created ? 'Added to your library' : 'You have added this before'}</Text>
              </View>
            ) : null}
            {created ? (
              <TouchableOpacity onPress={open} activeOpacity={0.8} className="min-h-14 py-3 rounded-2xl bg-th-primary items-center justify-center mb-3">
                <Text className="text-th-ink font-bold text-base">Open</Text>
              </TouchableOpacity>
            ) : null}
            {/* Can be added again, for example after the first copy was deleted */}
            <TouchableOpacity
              onPress={save}
              disabled={busy}
              activeOpacity={0.8}
              className={`min-h-14 py-3 px-4 rounded-2xl items-center justify-center ${saved ? 'bg-th-card2 border border-th-line3' : 'bg-th-primary'} ${busy ? 'opacity-50' : ''}`}
            >
              {/* One line of text with the icon inside it, made smaller if it does not fit. Some Samsung
                  phones draw text wider than it was measured, which cut "Add to my library" short. */}
              <Text
                className={`w-full text-center font-bold text-base ${saved ? 'text-th-text2' : 'text-th-ink'}`}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
              >
                <Ionicons name="add-circle-outline" size={18} color={saved ? C.accent : C.ink} />
                {'  '}
                {busy ? 'Adding...' : saved ? 'Add another copy' : 'Add to my library'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

      </ScrollView>
    </SafeAreaView>
  );
}