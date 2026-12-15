import * as SecureStore from 'expo-secure-store';
import * as SystemUI from 'expo-system-ui';
import { vars } from 'nativewind';
import { create } from 'zustand';
import palette from '@/constants/palette.json';

// Light and dark mode, and the screen background colour the user picked.
//
// Every colour of the app has a name with a dark and a light value (constants/palette.json):
// - classes use th-<name> (bg-th-card, text-th-muted...), which read CSS variables set on the root view
// - code uses C.<name> (icon colours, charts...), an object that is filled with the current values
// When the choice changes the screens are drawn again, so both pick up the new colours.

export type Mode = 'dark' | 'light';
export type TokenName = keyof typeof palette.tokens;
export type BackgroundKey = keyof typeof palette.backgrounds;

export const BACKGROUNDS = palette.backgrounds;
export const BACKGROUND_KEYS = Object.keys(BACKGROUNDS) as BackgroundKey[];

const STORE_KEY = 'repsy_theme';

function colours(mode: Mode, background: BackgroundKey): Record<TokenName, string> {
  const index = mode === 'dark' ? 0 : 1;
  const out = {} as Record<TokenName, string>;
  for (const [name, values] of Object.entries(palette.tokens)) out[name as TokenName] = values[index];
  out.bg = (BACKGROUNDS[background] ?? BACKGROUNDS.navy)[mode];
  return out;
}

// "#0B1422" -> "11 20 34", the form the th-<name> classes expect
function rgbParts(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

function readSaved(): { mode: Mode; background: BackgroundKey } {
  try {
    const saved = JSON.parse(SecureStore.getItem(STORE_KEY) ?? '{}');
    return {
      mode: saved.mode === 'light' ? 'light' : 'dark',
      background: saved.background in BACKGROUNDS ? saved.background : 'navy',
    };
  } catch {
    return { mode: 'dark', background: 'navy' };
  }
}

const initial = readSaved();

// The current colours, for code that needs a colour value (icons, charts, switches...)
export const C: Record<TokenName, string> = colours(initial.mode, initial.background);

type ThemeState = {
  mode: Mode;
  background: BackgroundKey;
  setMode: (mode: Mode) => void;
  setBackground: (background: BackgroundKey) => void;
};

function apply(mode: Mode, background: BackgroundKey) {
  Object.assign(C, colours(mode, background));
  // The colour behind every screen, seen for a moment while a page slides away
  SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});
  SecureStore.setItemAsync(STORE_KEY, JSON.stringify({ mode, background })).catch(() => {});
}

export const useTheme = create<ThemeState>((set, get) => ({
  ...initial,
  setMode: (mode) => {
    apply(mode, get().background);
    set({ mode });
  },
  setBackground: (background) => {
    apply(get().mode, background);
    set({ background });
  },
}));

SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});

// The CSS variables behind the th-<name> classes, set on the app's root view
export function themeVars(mode: Mode, background: BackgroundKey) {
  const values = colours(mode, background);
  const out: Record<string, string> = {};
  for (const name of Object.keys(values)) out[`--th-${name}`] = rgbParts(values[name as TokenName]);
  return vars(out);
}

// A background's name in a mode ("Black" is white in light mode, so it is called "White" there)
export function backgroundLabel(mode: Mode, background: BackgroundKey) {
  const entry = BACKGROUNDS[background];
  return mode === 'dark' ? entry.label : entry.lightLabel;
}

// For the settings preview: what a background looks like in a mode
export function backgroundColour(mode: Mode, background: BackgroundKey) {
  return BACKGROUNDS[background][mode];
}
