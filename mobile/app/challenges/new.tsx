import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Avatar } from '@/components/Avatar';
import { SocialService } from '@/services/socialService';
import { ChallengeService } from '@/services/challengeService';
import type { FriendRow } from '@/services/types/social';
import type { ChallengeMetric } from '@/services/types/challenge';
import { METRICS } from '@/lib/challengeFormat';
import { ApiError } from '@/lib/api';

const DURATIONS = [3, 7, 14, 30];

export default function NewChallenge() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [metric, setMetric] = useState<ChallengeMetric>('WORKOUTS');
  const [days, setDays] = useState(7);
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      SocialService.overview()
        .then((o) => setFriends(o.friends))
        .catch(() => setFriends([]));
    }, [])
  );

  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const create = async () => {
    if (!name.trim()) return Alert.alert('Name it', 'Give the challenge a name.');
    if (picked.length === 0) return Alert.alert('Invite someone', 'Choose at least one friend.');
    setSaving(true);
    try {
      const { id } = await ChallengeService.create({ name: name.trim(), metric, days, friendIds: picked });
      router.replace({ pathname: '/challenges/[id]', params: { id } } as any);
    } catch (e) {
      Alert.alert('Could not create it', e instanceof ApiError ? e.message : 'Something went wrong');
      setSaving(false);
    }
  };

  const label = 'text-[#DCE6F4] text-sm font-semibold mt-6 mb-2';

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="New challenge" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Text className="text-[#DCE6F4] text-sm font-semibold mb-2">Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={60}
            placeholder="e.g. Summer grind"
            placeholderTextColor="#7186A1"
            className="h-14 px-4 rounded-2xl bg-[#142238] border border-[#263B55] text-[#F1F5FB] text-base"
          />

          <Text className={label}>Who wins?</Text>
          {METRICS.map((m) => {
            const on = metric === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                onPress={() => setMetric(m.key)}
                activeOpacity={0.8}
                className={`flex-row items-center rounded-2xl p-3 mb-2 border ${on ? 'bg-[#192C46] border-[#719AD1]' : 'bg-[#142238] border-[#263B55]'}`}
              >
                <Ionicons name={m.icon} size={22} color={on ? '#8CB5EC' : '#7186A1'} />
                <View className="ml-3 flex-1">
                  <Text className="text-[#F1F5FB] font-bold">{m.title}</Text>
                  <Text className="text-[#91A5C0] text-xs mt-0.5">{m.hint}</Text>
                </View>
                {on ? <Ionicons name="checkmark-circle" size={22} color="#5BD6A0" /> : null}
              </TouchableOpacity>
            );
          })}

          <Text className={label}>How long? (starts now)</Text>
          <View className="flex-row">
            {DURATIONS.map((d) => (
              <TouchableOpacity
                key={d}
                onPress={() => setDays(d)}
                activeOpacity={0.8}
                className={`flex-1 h-12 rounded-2xl items-center justify-center mr-2 border ${days === d ? 'bg-[#719AD1] border-[#719AD1]' : 'bg-[#142238] border-[#263B55]'}`}
              >
                <Text className={`font-bold ${days === d ? 'text-[#0B1422]' : 'text-[#DCE6F4]'}`}>{d} days</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text className={label}>Invite friends ({picked.length}/9)</Text>
          {friends === null ? <ActivityIndicator color="#8CB5EC" /> : null}
          {friends && friends.length === 0 ? <Text className="text-[#91A5C0]">Add some friends first (Social tab).</Text> : null}
          {friends?.map((f) => {
            const on = picked.includes(f.user.id);
            return (
              <TouchableOpacity
                key={f.user.id}
                onPress={() => (on || picked.length < 9) && toggle(f.user.id)}
                activeOpacity={0.8}
                className={`flex-row items-center rounded-2xl p-3 mb-2 border ${on ? 'bg-[#192C46] border-[#719AD1]' : 'bg-[#142238] border-[#263B55]'}`}
              >
                <Avatar user={f.user} size={40} />
                <Text className="text-[#F1F5FB] font-semibold text-base ml-3 flex-1" numberOfLines={1}>
                  {f.user.displayName || f.user.username}
                </Text>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? '#5BD6A0' : '#7186A1'} />
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            onPress={create}
            disabled={saving}
            activeOpacity={0.8}
            className={`h-14 rounded-2xl bg-[#719AD1] items-center justify-center mt-6 ${saving ? 'opacity-50' : ''}`}
          >
            <Text className="text-[#0B1422] font-bold text-base">{saving ? 'Creating...' : 'Start challenge'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}