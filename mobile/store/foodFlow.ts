import { create } from 'zustand';

// Remembers what was added while the food search screen is open, so several foods can be added in a row
type FlowState = {
  added: string[];
  push: (name: string) => void;
  clear: () => void;
};

export const useFoodFlow = create<FlowState>((set) => ({
  added: [],
  push: (name) => set((state) => ({ added: [...state.added, name] })),
  clear: () => set({ added: [] }),
}));