import { describe, it, expect, beforeEach } from 'vitest';
import {
  THEME_STORAGE_KEY,
  readStoredThemePreference,
  saveThemePreference,
  resolveTheme,
} from '../src/lib/theme.ts';

function installMockStorage() {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
  (globalThis as unknown as { window: { localStorage: typeof mockLocalStorage } }).window = {
    localStorage: mockLocalStorage,
  };
}

describe('Theme preference resolution and persistence', () => {
  beforeEach(() => {
    installMockStorage();
  });

  it('resolves Device (auto) mode from system preference', () => {
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('auto', true)).toBe('dark');
  });

  it('respects explicit Light and Dark overrides regardless of OS setting', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('defaults to auto and ignores corrupt storage values', () => {
    expect(readStoredThemePreference()).toBe('auto');
    window.localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(readStoredThemePreference()).toBe('auto');
  });

  it('persists and reloads Device, Light, and Dark choices', () => {
    saveThemePreference('dark');
    expect(readStoredThemePreference()).toBe('dark');
    saveThemePreference('light');
    expect(readStoredThemePreference()).toBe('light');
    saveThemePreference('auto');
    expect(readStoredThemePreference()).toBe('auto');
  });
});
