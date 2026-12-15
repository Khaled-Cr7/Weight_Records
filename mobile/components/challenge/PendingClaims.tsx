import React, { useCallback, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ChallengeService } from '@/services/challengeService';
import type { PendingClaim } from '@/services/types/challenge';
import { shortDate } from '@/lib/challengeFormat';
import { ApiError } from '@/lib/api';
import { formatWeight } from '@/lib/units';

import { showAlert, showToast } from '@/components/ui/Dialog';
import { C } from '@/lib/theme';
function liftText(claim: PendingClaim): string {
  const { weightKg, reps } = claim.set;
  return weightKg > 0 ? `${formatWeight(weightKg)} x ${reps}` : `${reps} reps`;
}

// "Did you really lift this?" Asked after a workout, a lift only counts once the person confirms it.
export function PendingClaims({ challengeId, onChanged }: { challengeId?: string; onChanged?: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<PendingClaim[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const all = await ChallengeService.pending();
      setItems(challengeId ? all.filter((item) => item.challengeId === challengeId) : all);
    } catch {
      setItems([]);
    }
  }, [challengeId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const confirm = async (item: PendingClaim) => {
    setBusy(item.set.setId + item.challengeId);
    try {
      const result = await ChallengeService.confirmLift(item.challengeId, item.set.setId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(result.won ? `You win! You were first to lift it in "${item.challengeName}".` : `Lift confirmed. Your ${liftText(item)} is on the leaderboard.`);
      await load();
      onChanged?.();
    } catch (e) {
      showAlert('Could not confirm', e instanceof ApiError ? e.message : 'Something went wrong');
      await load();
    } finally {
      setBusy(null);
    }
  };

  const skip = async (item: PendingClaim) => {
    setBusy(item.set.setId + item.challengeId);
    try {
      await ChallengeService.dismissLift(item.challengeId, item.set.setId);
      await load();
      onChanged?.();
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  if (items.length === 0) return null;

  return (
    <View className="mb-5">
      {items.map((item) => {
        const key = item.challengeId + item.set.setId;
        const disabled = busy === key;
        return (
          <LinearGradient key={key} colors={[C.violet1, C.violet2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: '#5B4A9E' }}>
            <View className="flex-row items-center">
              <Ionicons name="shield-checkmark" size={18} color={C.purple} />
              <Text className="text-th-purple text-xs font-extrabold tracking-widest ml-2">CONFIRM YOUR LIFT</Text>
            </View>
            <Text className="text-th-text text-2xl font-extrabold mt-3">{liftText(item)}</Text>
            <Text className="text-th-text2 mt-1">{item.exercise?.name}</Text>
            <Text className="text-th-muted text-xs mt-2">
              {item.set.workoutName} · {shortDate(item.set.performedAt)} · for "{item.challengeName}"
            </Text>
            <Text className="text-th-text2 text-sm mt-3">Did you really do this? Only confirmed lifts count.</Text>

            <View className="flex-row mt-4">
              <TouchableOpacity onPress={() => confirm(item)} disabled={disabled} activeOpacity={0.8} className={`flex-1 h-12 rounded-2xl bg-th-green items-center justify-center ${disabled ? 'opacity-50' : ''}`}>
                <Text className="text-th-ink font-extrabold">Yes, count it</Text>
              </TouchableOpacity>
            </View>
            <View className="flex-row mt-2">
              <TouchableOpacity
                onPress={() => router.push({ pathname: '/workout/edit', params: { id: item.set.workoutId } } as any)}
                disabled={disabled}
                activeOpacity={0.8}
                className="flex-1 h-11 rounded-2xl bg-th-card2 border border-th-line2 items-center justify-center mr-2"
              >
                <Text className="text-th-text2 font-bold text-sm">Fix a typo</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => skip(item)} disabled={disabled} activeOpacity={0.8} className="flex-1 h-11 rounded-2xl bg-th-card2 border border-th-line2 items-center justify-center">
                <Text className="text-th-red font-bold text-sm">No, skip it</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        );
      })}
    </View>
  );
}
