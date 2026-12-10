import React from 'react';
import { Image, StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui/Text';
import { plural, programImage } from '@/lib/routineFormat';
import type { ProgramSummary } from '@/services/types/program';

// Shared design pieces, so the same touches (gradients, big faint icons running off the edge,
// pill chips, faint numbers) look the same on every screen.

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Gradients in the app's blues
export const GRADIENTS = {
  hero: ['#1F3A60', '#2E5A94'] as [string, string], // main call to action
  deep: ['#172B47', '#22406A'] as [string, string], // quieter header
  ocean: ['#1D4F7A', '#3A86BF'] as [string, string],
  indigo: ['#28408A', '#5A62C2'] as [string, string],
  steel: ['#26405F', '#4B6E96'] as [string, string],
  mint: ['#14524A', '#2F8F7C'] as [string, string], // good news (done, goal reached)
};

// Accent for the nth item in a list (cards, routines), from the same blues
export const ACCENTS = ['#719AD1', '#8CB5EC', '#5E86BD', '#A3C4F0'];
export const accentAt = (index: number) => ACCENTS[index % ACCENTS.length];

// A big icon, faint, running off a corner of a card
export function GhostIcon({ icon, size = 120, right = -16, top, bottom = -20, opacity = 0.14 }: { icon: IconName; size?: number; right?: number; top?: number; bottom?: number; opacity?: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', right, ...(top !== undefined ? { top } : { bottom }), opacity }}>
      <Ionicons name={icon} size={size} color="#FFFFFF" />
    </View>
  );
}

// A gradient card with a ghost icon. Children go on top.
export function HeroCard({
  colors = GRADIENTS.hero,
  icon,
  iconSize = 150,
  style,
  children,
}: {
  colors?: [string, string];
  icon?: IconName;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[{ borderRadius: 26, padding: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#FFFFFF14' }, style]}
    >
      {icon ? <GhostIcon icon={icon} size={iconSize} /> : null}
      {children}
    </LinearGradient>
  );
}

// Small see-through pill for use on gradient cards
export function Chip({ icon, text }: { icon?: IconName; text: string }) {
  return (
    <View className="flex-row items-center bg-black/25 rounded-full px-3 py-1.5 mr-2 mb-2">
      {icon ? <Ionicons name={icon} size={13} color="#FFFFFF" style={{ marginRight: 6 }} /> : null}
      <Text className="text-white text-xs font-semibold">{text}</Text>
    </View>
  );
}

// A square gradient tile with a title, a hint and a ghost icon (like the Social tiles)
export function GradientTile({
  title,
  hint,
  icon,
  colors,
  badge,
  height = 124,
  onPress,
}: {
  title: string;
  hint: string;
  icon: IconName;
  colors: [string, string];
  badge?: number;
  height?: number;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.88} className="flex-1">
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 16, height, overflow: 'hidden', justifyContent: 'flex-end' }}>
        <GhostIcon icon={icon} size={92} right={-12} top={-10} opacity={0.22} />
        {badge ? (
          <View className="absolute top-3 left-3 bg-white min-w-[24px] h-6 px-2 rounded-full items-center justify-center">
            <Text style={{ color: colors[0] }} className="text-xs font-extrabold">
              {badge}
            </Text>
          </View>
        ) : null}
        <Text className="text-white text-lg font-extrabold" numberOfLines={1}>
          {title}
        </Text>
        <Text className="text-white/85 text-xs mt-0.5" numberOfLines={2}>
          {hint}
        </Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

// Glow colour behind each program picture
export function programAccent(imageKey: string | null): string {
  switch (imageKey) {
    case 'dumbell':
      return '#8CB5EC';
    case 'plates':
      return '#5E86BD';
    case 'incline':
      return '#A3C4F0';
    default:
      return '#719AD1';
  }
}

// Full-width program card: dark on the left, tinted on the right, the picture tilted off the edge
export function ProgramWideCard({ program, height = 150, onPress }: { program: ProgramSummary; height?: number; onPress: () => void }) {
  const accent = programAccent(program.imageKey);
  const picture = Math.min(height * 1.05, 190);

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={{ height, marginBottom: 12 }} className="rounded-3xl overflow-hidden border border-[#263B55]">
      <LinearGradient colors={['#142238', '#142238', `${accent}47`]} locations={[0, 0.45, 1]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      <View
        style={{
          position: 'absolute',
          right: -picture * 0.12,
          top: (height - picture) / 2,
          width: picture,
          height: picture,
          borderRadius: picture / 2,
          backgroundColor: `${accent}26`,
        }}
      />
      <Image
        source={programImage(program.imageKey)}
        resizeMode="contain"
        style={{ position: 'absolute', right: -picture * 0.08, top: (height - picture) / 2, width: picture, height: picture, transform: [{ rotate: '-12deg' }] }}
      />
      <View className="flex-1 p-5 justify-between" style={{ width: '62%' }}>
        <View className="self-start rounded-full px-3 py-1" style={{ backgroundColor: `${accent}33` }}>
          <Text className="text-[#DCE6F4] text-xs font-semibold">{`${plural(program.routineCount, 'routine')} `}</Text>
        </View>
        <View>
          <Text className="text-[#F1F5FB] text-2xl font-bold" numberOfLines={1}>
            {program.name}
          </Text>
          {program.description ? (
            <Text className="text-[#91A5C0] text-xs mt-1 leading-4" numberOfLines={2}>
              {program.description}
            </Text>
          ) : null}
        </View>
        <View className="flex-row items-center">
          <Text className="text-[#8CB5EC] text-xs font-bold tracking-widest">VIEW PROGRAM</Text>
          <Ionicons name="arrow-forward" size={14} color="#8CB5EC" style={{ marginLeft: 6 }} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

// Section title with an optional action on the right
export function SectionTitle({ title, hint, action, onAction }: { title: string; hint?: string; action?: string; onAction?: () => void }) {
  return (
    <View className="flex-row items-end justify-between mt-8 mb-3">
      <View className="flex-1 pr-3">
        <Text className="text-[#F1F5FB] text-xl font-bold">{title}</Text>
        {hint ? <Text className="text-[#91A5C0] text-sm mt-1">{hint}</Text> : null}
      </View>
      {action ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text className="text-[#8CB5EC] text-sm font-semibold">{action}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// Icon in a soft tinted circle (for stat tiles and rows)
export function IconBubble({ icon, color = '#8CB5EC', size = 36 }: { icon: IconName; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}26` }} className="items-center justify-center">
      <Ionicons name={icon} size={size * 0.5} color={color} />
    </View>
  );
}
