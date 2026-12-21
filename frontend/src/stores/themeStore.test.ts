import { afterEach, describe, expect, it } from 'vitest';
import { useThemeStore } from './themeStore';

describe('theme store default', () => {
  afterEach(() => {
    localStorage.clear();
    useThemeStore.setState({ dark: false });
  });

  it('defaults to the light theme for a fresh visitor', () => {
    expect(useThemeStore.getInitialState().dark).toBe(false);
  });

  it('still toggles to dark and back', () => {
    useThemeStore.setState({ dark: false });
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().dark).toBe(true);
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().dark).toBe(false);
  });
});
