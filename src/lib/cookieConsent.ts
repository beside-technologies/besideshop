export const COOKIE_CONSENT_STORAGE_KEY = 'besideshop_cookie_consent';
export const COOKIE_CONSENT_VERSION = '1.0';

export interface CookieConsentState {
  version: string;
  updatedAt: string;
  necessary: true;
  preferences: boolean;
  analytics: boolean;
}

export function createDefaultConsent(): CookieConsentState {
  return {
    version: COOKIE_CONSENT_VERSION,
    updatedAt: new Date().toISOString(),
    necessary: true,
    preferences: false,
    analytics: false,
  };
}

export function readCookieConsent(): CookieConsentState | null {
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (parsed.version !== COOKIE_CONSENT_VERSION) return null;
    if (typeof parsed.preferences !== 'boolean' || typeof parsed.analytics !== 'boolean') {
      return null;
    }
    return {
      version: COOKIE_CONSENT_VERSION,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      necessary: true,
      preferences: parsed.preferences,
      analytics: parsed.analytics,
    };
  } catch {
    return null;
  }
}

export function saveCookieConsent(preferences: boolean, analytics: boolean): CookieConsentState {
  const next: CookieConsentState = {
    version: COOKIE_CONSENT_VERSION,
    updatedAt: new Date().toISOString(),
    necessary: true,
    preferences,
    analytics,
  };
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors when storage is restricted.
  }
  return next;
}
