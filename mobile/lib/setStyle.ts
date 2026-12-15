import type { SetType } from '@/services/types/program';
import { C } from '@/lib/theme';

type Look = { label: string; short: string; bg: string; text: string; border: string };

// One look for each kind of set, used everywhere sets are shown.
// The colours are read when a screen is drawn, so they follow the light or dark theme.
function look(label: string, short: string, colours: () => Pick<Look, 'bg' | 'text' | 'border'>): Look {
  return {
    label,
    short,
    get bg() { return colours().bg; },
    get text() { return colours().text; },
    get border() { return colours().border; },
  };
}

export const SET_STYLE: Record<SetType, Look> = {
  NORMAL: look('Working set', 'sets', () => ({ bg: C.sel, text: C.accent, border: C.selline })),
  WARMUP: look('Warm-up', 'warm-up', () => ({ bg: C.warmbg, text: C.warmtext, border: C.warmline })),
  DROP: look('Drop set', 'drop', () => ({ bg: C.dropbg, text: C.droptext, border: C.dropline })),
};
