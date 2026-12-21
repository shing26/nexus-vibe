import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface ThemeStore {
  dark: boolean;
  toggle: () => void;
}

export const useThemeStore = create<ThemeStore>()(
  persist(
    (set) => ({
      // Light is the default presentation as of the home visual-alignment round
      // (2026-12-21): the public home page is specified against the light
      // sample, and the shell shares this store. `persist` still restores a
      // reader's stored dark choice on top of this; the navbar toggle is
      // unchanged, so dark remains fully reachable.
      dark: false,
      toggle: () => set((s) => ({ dark: !s.dark })),
    }),
    { name: 'nexus-vibe-theme' }
  )
);
