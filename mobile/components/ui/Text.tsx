import React, { createContext, forwardRef, useContext, type ComponentRef } from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { cssInterop } from 'nativewind';

// The app's own font (Inter) for every piece of text, so the app looks the same on every phone.
// Without it Android draws with the phone's system font: Samsung's font is wider than the one React
// Native measured with, so the last letters of a word were cut off ("Trainin", "Nutritio").
//
// On Android a custom font has one file per weight, and fontWeight alone does not pick the file,
// so the weight (from font-bold, font-semibold... or a style) is turned into the matching file here.

export const FONT = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
} as const;

const BY_WEIGHT: Record<string, string> = {
  '100': FONT.regular,
  '200': FONT.regular,
  '300': FONT.regular,
  '400': FONT.regular,
  normal: FONT.regular,
  '500': FONT.medium,
  '600': FONT.semibold,
  '700': FONT.bold,
  bold: FONT.bold,
  '800': FONT.extrabold,
  '900': FONT.extrabold,
};

// How much the phone's "font size" setting may enlarge text (bigger breaks buttons and rows)
export const MAX_FONT_SCALE = 1.2;

// The font of the text around a nested <Text>, so a plain nested piece keeps its parent's weight
const ParentFont = createContext<string | null>(null);

function fontFor(style: StyleProp<TextStyle>, inherited: string | null): { family: string | null; style: StyleProp<TextStyle> } {
  const flat = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return { family: flat.fontFamily, style }; // a font chosen on purpose (e.g. monospace)
  const family = flat.fontWeight !== undefined ? (BY_WEIGHT[String(flat.fontWeight)] ?? FONT.regular) : (inherited ?? FONT.regular);
  // fontWeight back to normal, or Android would thicken the bold file a second time
  return { family, style: [style, { fontFamily: family, fontWeight: 'normal' }] };
}

type TextRef = ComponentRef<typeof RNText>;
type TextInputRef = ComponentRef<typeof RNTextInput>;

export const Text = forwardRef<TextRef, TextProps>(function Text({ style, maxFontSizeMultiplier = MAX_FONT_SCALE, ...props }, ref) {
  const inherited = useContext(ParentFont);
  const font = fontFor(style, inherited);
  return (
    <ParentFont.Provider value={font.family}>
      <RNText ref={ref} maxFontSizeMultiplier={maxFontSizeMultiplier} {...props} style={font.style} />
    </ParentFont.Provider>
  );
});
// Lets the shared Text be used with a ref type, like React Native's
export type Text = TextRef;

export const TextInput = forwardRef<TextInputRef, TextInputProps>(function TextInput(
  { style, maxFontSizeMultiplier = MAX_FONT_SCALE, ...props },
  ref
) {
  return <RNTextInput ref={ref} maxFontSizeMultiplier={maxFontSizeMultiplier} {...props} style={fontFor(style, null).style} />;
});
export type TextInput = TextInputRef;

// NativeWind: turn className into style for these components too
cssInterop(Text, { className: 'style' });
cssInterop(TextInput, { className: { target: 'style', nativeStyleToProp: { textAlign: true } } });
