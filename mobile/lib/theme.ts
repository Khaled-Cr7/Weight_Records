import * as SecureStore from 'expo-secure-store';
import * as SystemUI from 'expo-system-ui';
import { vars } from 'nativewind';
import { create } from 'zustand';
import palette from '@/constants/palette.json';

// Light and dark mode.
//
// Every colour of the app has a name with a dark and a light value (constants/palette.json):
// - classes use th-<name> (bg-th-card, text-th-muted...), which read CSS variables set on the root view
// - code uses C.<name> (icon colours, charts...), an object that is filled with the current values
// When the mode changes the screens are drawn again, so both pick up the new colours.

export type Mode = 'dark' | 'light';
export type TokenName = keyof typeof palette.tokens;

const STORE_KEY = 'repsy_theme';

function colours(mode: Mode): Record<TokenName, string> {
  const index = mode === 'dark' ? 0 : 1;
  const out = {} as Record<TokenName, string>;
  for (const [name, values] of Object.entries(palette.tokens)) out[name as TokenName] = values[index];
  return out;
}

// "#0B1422" -> "11 20 34", the form the th-<name> classes expect
function rgbParts(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

function readSaved(): Mode {
  try {
    return JSON.parse(SecureStore.getItem(STORE_KEY) ?? '{}').mode === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

const initial = readSaved();

// The current colours, for code that needs a colour value (icons, charts, switches...)
export const C: Record<TokenName, string> = colours(initial);

type ThemeState = {
  mode: Mode;
  setMode: (mode: Mode) => void;
};

export const useTheme = create<ThemeState>((set) => ({
  mode: initial,
  setMode: (mode) => {
    Object.assign(C, colours(mode));
    // The colour behind every screen, seen for a moment while a page slides away
    SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});
    SecureStore.setItemAsync(STORE_KEY, JSON.stringify({ mode })).catch(() => {});
    set({ mode });
  },
}));

SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});

// The CSS variables behind the th-<name> classes, set on the app's root view
export function themeVars(mode: Mode) {
  const values = colours(mode);
  const out: Record<string, string> = {};
  for (const name of Object.keys(values)) out[`--th-${name}`] = rgbParts(values[name as TokenName]);
  return vars(out);
}
