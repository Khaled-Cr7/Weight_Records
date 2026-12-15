import React, { useCallback, useState } from 'react';
import { ScrollView, Switch, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DurationSheet } from '@/components/DurationSheet';
import { formatDuration } from '@/lib/workoutFormat';
import { ApiError } from '@/lib/api';
import { SettingsService } from '@/services/settingsService';
import { LeaderboardService } from '@/services/leaderboardService';
import type { UserSettings } from '@/services/types/auth';
import { useAuth } from '@/store/auth';

import { showAlert } from '@/components/ui/Dialog';
import { C, backgroundLabel, useTheme } from '@/lib/theme';
type IconName = keyof typeof Ionicons.glyphMap;

const DEFAULTS: UserSettings = { weightUnit: 'KG', defaultRestSeconds: 90, weeklyWorkoutGoal: 3 };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="mt-6">
      <Text className="text-th-muted text-xs font-bold tracking-widest mb-2 ml-1">{title}</Text>
      <View className="bg-th-card border border-th-line rounded-2xl overflow-hidden">{children}</View>
    </View>
  );
}

// One line of a section. `last` drops the divider under it.
function Row({
  icon,
  label,
  value,
  onPress,
  right,
  danger,
  last,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  danger?: boolean;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.8}
      className={`flex-row items-center px-4 min-h-[56px] py-3 ${last ? '' : 'border-b border-th-raise2'}`}
    >
      <Ionicons name={icon} size={20} color={danger ? C.red : C.accent} />
      <Text className={`font-semibold text-base ml-3 flex-1 ${danger ? 'text-th-red' : 'text-th-text'}`}>{label}</Text>
      {value ? <Text className="text-th-muted mr-2">{value}</Text> : null}
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={C.dim} /> : null)}
    </TouchableOpacity>
  );
}

// Two or more choices side by side
function Segmented<T extends string | number>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <View className="flex-row bg-th-bg rounded-xl p-1">
      {options.map((option) => {
        const on = option.key === value;
        return (
          <TouchableOpacity
            key={String(option.key)}
            onPress={() => onChange(option.key)}
            activeOpacity={0.85}
            className={`flex-1 h-10 rounded-lg items-center justify-center ${on ? 'bg-th-primary' : ''}`}
          >
            <Text className={`font-bold ${on ? 'text-th-ink' : 'text-th-muted'}`}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const setSettings = useAuth((state) => state.setSettings);
  const signOut = useAuth((state) => state.signOut);
  const settings = user?.settings ?? DEFAULTS;

  const [restSheet, setRestSheet] = useState(false);
  const [visible, setVisible] = useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      // Fresh copy from the server (another device may have changed it)
      SettingsService.get().then(setSettings).catch(() => undefined);
      LeaderboardService.getPrivacy().then(setVisible).catch(() => undefined);
    }, [setSettings])
  );

  // Shows the change at once and puts it back if the server says no
  const save = async (patch: Partial<UserSettings>) => {
    const before = settings;
    setSettings({ ...settings, ...patch });
    try {
      setSettings(await SettingsService.update(patch));
    } catch (e) {
      setSettings(before);
      showAlert('Not saved', e instanceof ApiError ? e.message : 'Check your connection and try again.');
    }
  };

  const toggleVisible = async (next: boolean) => {
    setVisible(next);
    try {
      setVisible(await LeaderboardService.setPrivacy(next));
    } catch {
      setVisible(!next);
      showAlert('Not saved', 'Check your connection and try again.');
    }
  };

  const confirmSignOut = () =>
    showAlert('Sign out?', 'You can sign back in at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  const mode = useTheme((state) => state.mode);
  const background = useTheme((state) => state.background);

  if (!user) return null;

  return (
    <SafeAreaView className="flex-1 bg-th-bg" edges={['top']}>
      <ScreenHeader title="Settings" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }}>
        <Section title="ACCOUNT">
          <Row icon="person-circle-outline" label="Edit profile" onPress={() => router.push('/profile-edit')} />
          <Row icon="mail-outline" label="Email" value={user.email} onPress={() => router.push('/settings/email' as any)} />
          <Row icon="key-outline" label="Change password" onPress={() => router.push('/settings/password' as any)} last />
        </Section>

        <Section title="APPEARANCE">
          <Row
            icon={mode === 'dark' ? 'moon-outline' : 'sunny-outline'}
            label="Theme and background"
            value={`${mode === 'dark' ? 'Dark' : 'Light'} · ${backgroundLabel(mode, background)}`}
            onPress={() => router.push('/settings/appearance' as any)}
            last
          />
        </Section>

        <Section title="UNITS">
          <View className="px-4 py-4">
            <Text className="text-th-text font-semibold text-base">Weight</Text>
            <Text className="text-th-muted text-xs mt-1 mb-3">Used for your workouts, routines, records, challenges and leaderboards.</Text>
            <Segmented
              options={[
                { key: 'KG', label: 'Kilograms (kg)' },
                { key: 'LB', label: 'Pounds (lb)' },
              ]}
              value={settings.weightUnit}
              onChange={(weightUnit) => weightUnit !== settings.weightUnit && save({ weightUnit })}
            />
          </View>
        </Section>

        <Section title="TRAINING">
          <View className="px-4 py-4 border-b border-th-raise2">
            <Text className="text-th-text font-semibold text-base">Weekly workout goal</Text>
            <Text className="text-th-muted text-xs mt-1 mb-3">How many workouts a week you aim for. Shown on your Home screen.</Text>
            <View className="flex-row justify-between">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => {
                const on = n === settings.weeklyWorkoutGoal;
                return (
                  <TouchableOpacity
                    key={n}
                    onPress={() => !on && save({ weeklyWorkoutGoal: n })}
                    activeOpacity={0.85}
                    className={`w-10 h-10 rounded-full items-center justify-center border ${on ? 'bg-th-primary border-th-primary' : 'border-th-line2'}`}
                  >
                    <Text className={`font-bold ${on ? 'text-th-ink' : 'text-th-text2'}`}>{n}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <Row
            icon="timer-outline"
            label="Default rest time"
            value={formatDuration(settings.defaultRestSeconds)}
            onPress={() => setRestSheet(true)}
            last
          />
        </Section>

        <Section title="NUTRITION">
          <Row icon="nutrition-outline" label="Calorie and macro goals" onPress={() => router.push('/nutrition-goals' as any)} last />
        </Section>

        <Section title="PRIVACY">
          <Row
            icon="podium-outline"
            label="Show me on leaderboards"
            right={
              <Switch
                value={visible ?? true}
                disabled={visible === null}
                onValueChange={toggleVisible}
                trackColor={{ false: C.line, true: C.primary }}
                thumbColor={C.text}
              />
            }
          />
          <Row icon="ban-outline" label="Blocked users" onPress={() => router.push('/blocked')} last />
        </Section>

        <Section title="ABOUT">
          <Row icon="document-text-outline" label="Data sources" onPress={() => router.push('/data-sources' as any)} />
          <Row icon="information-circle-outline" label="Version" value={Constants.expoConfig?.version ?? '1.0.0'} last />
        </Section>

        <Section title="SESSION">
          <Row icon="log-out-outline" label="Sign out" onPress={confirmSignOut} />
          <Row icon="trash-outline" label="Delete account" danger onPress={() => router.push('/settings/delete-account' as any)} last />
        </Section>
      </ScrollView>

      <DurationSheet
        visible={restSheet}
        title="Default rest time"
        subtitle="Used for new exercises in workouts and routines"
        initial={settings.defaultRestSeconds}
        max={600}
        confirmLabel="Save"
        onClose={() => setRestSheet(false)}
        onConfirm={(seconds) => {
          setRestSheet(false);
          if (seconds !== settings.defaultRestSeconds) void save({ defaultRestSeconds: seconds });
        }}
      />
    </SafeAreaView>
  );
}
