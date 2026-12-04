import { describe, it, expect, beforeEach } from 'vitest';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  COOKIE_CONSENT_VERSION,
  createDefaultConsent,
  readCookieConsent,
  saveCookieConsent,
} from '../src/lib/cookieConsent.ts';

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
  return store;
}

describe('cookieConsent (NDPA 2023 opt-in defaults)', () => {
  beforeEach(() => {
    installMockStorage();
  });

  it('defaults non-essential categories to off', () => {
    const defaults = createDefaultConsent();
    expect(defaults.necessary).toBe(true);
    expect(defaults.preferences).toBe(false);
    expect(defaults.analytics).toBe(false);
    expect(defaults.version).toBe(COOKIE_CONSENT_VERSION);
  });

  it('returns null before consent is saved and persists explicit choices', () => {
    expect(readCookieConsent()).toBeNull();
    const saved = saveCookieConsent(true, false);
    expect(saved.preferences).toBe(true);
    expect(saved.analytics).toBe(false);

    const loaded = readCookieConsent();
    expect(loaded).not.toBeNull();
    expect(loaded?.necessary).toBe(true);
    expect(loaded?.preferences).toBe(true);
    expect(loaded?.analytics).toBe(false);
  });

  it('invalidates outdated consent versions so users are re-prompted', () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify({ version: '0.1', necessary: true, preferences: true, analytics: true })
    );
    expect(readCookieConsent()).toBeNull();
  });
});
