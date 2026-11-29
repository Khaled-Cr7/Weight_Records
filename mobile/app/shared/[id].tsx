import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { ShareService } from '@/services/shareService';
import type { SharedExercise, SharedSet, SharePreview } from '@/services/types/share';
import { ApiError } from '@/lib/api';

function setText(set: SharedSet): string {
  const reps = set.repMode === 'RANGE' ? `${set.targetRepsMin}-${set.targetRepsMax}` : `${set.targetReps}`;
  return set.targetWeightKg ? `${set.targetWeightKg} kg x ${reps}` : `${reps} reps`;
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
      <SafeAreaView className="flex-1 bg-[#0B1422]">
        <ScreenHeader />
        <View className="flex-1 items-center justify-center px-8">
          {error ? <Text className="text-[#F2A0A0] text-center">{error}</Text> : <ActivityIndicator color="#8CB5EC" />}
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
    } catch (e) {
      Alert.alert('Could not add it', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const open = () => {
    if (!created) return;
    if (created.kind === 'PROGRAM') router.push({ pathname: '/programs/[id]', params: { id: created.id } } as any);
    else router.push({ pathname: '/routines/[id]', params: { id: created.id } } as any);
  };

  const remove = () =>
    Alert.alert(share.isMine ? 'Take back this share?' : 'Remove from your inbox?', share.isMine ? 'Your friend will no longer see it.' : 'Anything you already added to your library stays.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: share.isMine ? 'Take back' : 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await ShareService.remove(share.id);
            router.back();
          } catch (e) {
            Alert.alert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
          }
        },
      },
    ]);

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader />
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }}>
        {share.sender ? (
          <View className="flex-row items-center mb-5">
            <Avatar user={share.sender} size={36} />
            <Text className="text-[#91A5C0] ml-3 flex-1">
              {share.isMine ? 'You shared this' : `${share.sender.displayName || share.sender.username} shared this with you`}
            </Text>
          </View>
        ) : null}

        <Text className="text-[#91A5C0] text-xs font-bold tracking-widest">{share.kind === 'PROGRAM' ? 'PROGRAM' : 'ROUTINE'}</Text>
        <Text className="text-[#F1F5FB] text-3xl font-bold mt-1">{content.name}</Text>
        {content.description ? <Text className="text-[#DCE6F4] mt-2">{content.description}</Text> : null}
        <Text className="text-[#7186A1] text-xs mt-2">A copy from {new Date(share.createdAt).toLocaleDateString()}. Later changes by the sender don't affect it.</Text>

        {content.routines.map((routine, index) => (
          <View key={index} className="mt-6">
            {share.kind === 'PROGRAM' ? <Text className="text-[#F1F5FB] text-lg font-bold mb-2">{routine.name}</Text> : null}
            {routine.exercises.length === 0 ? <Text className="text-[#91A5C0]">No exercises.</Text> : null}
            {routine.exercises.map((exercise, i) => (
              <View key={i} className="bg-[#142238] border border-[#263B55] rounded-2xl p-3 mb-2">
                <Text className="text-[#F1F5FB] font-semibold">{exercise.name}</Text>
                <Text className="text-[#91A5C0] text-xs mt-1">{exerciseLine(exercise)}</Text>
              </View>
            ))}
          </View>
        ))}

        {!share.isMine ? (
          saved ? (
            <View className="mt-6">
              <Text className="text-[#5BD6A0] font-semibold text-center">Added to your library</Text>
              {created ? (
                <TouchableOpacity onPress={open} activeOpacity={0.8} className="h-14 rounded-2xl bg-[#719AD1] items-center justify-center mt-3">
                  <Text className="text-[#0B1422] font-bold text-base">Open</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            <TouchableOpacity
              onPress={save}
              disabled={busy}
              activeOpacity={0.8}
              className={`h-14 rounded-2xl bg-[#719AD1] items-center justify-center mt-6 ${busy ? 'opacity-50' : ''}`}
            >
              <Text className="text-[#0B1422] font-bold text-base">{busy ? 'Adding...' : 'Add to my library'}</Text>
            </TouchableOpacity>
          )
        ) : null}

        <TouchableOpacity onPress={remove} activeOpacity={0.8} className="h-12 rounded-2xl items-center justify-center mt-3">
          <Text className="text-[#F2A0A0] font-semibold">{share.isMine ? 'Take back' : 'Remove'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}