import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Shield, SlidersHorizontal } from 'lucide-react';
import {
  CookieConsentState,
  createDefaultConsent,
  readCookieConsent,
  saveCookieConsent,
} from '../../lib/cookieConsent.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Button } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';

interface CookieConsentBannerProps {
  preferencesModalOpen: boolean;
  onOpenPreferences: () => void;
  onClosePreferences: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  preferencesModalOpen,
  onOpenPreferences,
  onClosePreferences,
}) => {
  const [savedConsent, setSavedConsent] = useState<CookieConsentState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [draftPreferences, setDraftPreferences] = useState(false);
  const [draftAnalytics, setDraftAnalytics] = useState(false);

  useEffect(() => {
    const existing = readCookieConsent();
    setSavedConsent(existing);
    if (existing) {
      setDraftPreferences(existing.preferences);
      setDraftAnalytics(existing.analytics);
    } else {
      const defaults = createDefaultConsent();
      setDraftPreferences(defaults.preferences);
      setDraftAnalytics(defaults.analytics);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!preferencesModalOpen) return;
    const current = savedConsent ?? createDefaultConsent();
    setDraftPreferences(current.preferences);
    setDraftAnalytics(current.analytics);
  }, [preferencesModalOpen, savedConsent]);

  const handleAcceptAll = () => {
    const next = saveCookieConsent(true, true);
    setSavedConsent(next);
    setDraftPreferences(true);
    setDraftAnalytics(true);
    onClosePreferences();
  };

  const handleRejectNonEssential = () => {
    const next = saveCookieConsent(false, false);
    setSavedConsent(next);
    setDraftPreferences(false);
    setDraftAnalytics(false);
    onClosePreferences();
  };

  const handleSaveCustom = () => {
    const next = saveCookieConsent(draftPreferences, draftAnalytics);
    setSavedConsent(next);
    onClosePreferences();
  };

  if (!hydrated) return null;

  const showBanner = savedConsent === null && !preferencesModalOpen;

  return (
    <>
      {showBanner && (
        <aside
          role="region"
          aria-label="Cookie preferences notice"
          className="fixed bottom-4 left-4 right-4 z-40 max-w-4xl mx-auto bg-surface border border-line-strong rounded-xl shadow-2xl p-4 sm:p-5"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 text-left">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Shield className="w-4 h-4 text-accent flex-shrink-0" />
                  <span>Your cookie choices</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenPreferences}
                  className="sm:hidden inline-flex items-center gap-1 text-xs font-semibold text-accent underline"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Preferences</span>
                </button>
              </div>
              <p className="text-xs sm:text-sm text-ink-muted leading-relaxed max-w-2xl">
                We use strictly necessary storage to keep BesideShop secure and working properly. Optional preference and analytics cookies stay off unless you choose to enable them. Read our{' '}
                <Link to="/privacy" className="font-semibold text-accent underline">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 flex-shrink-0">
              <Button
                variant="ghost"
                className="hidden sm:inline-flex border border-line"
                onClick={onOpenPreferences}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Preferences</span>
              </Button>
              <Button variant="secondary" className="px-3 text-xs sm:text-sm sm:px-4" onClick={handleRejectNonEssential}>
                Reject optional
              </Button>
              <Button variant="primary" className="px-3 text-xs sm:text-sm sm:px-4" onClick={handleAcceptAll}>
                Accept all
              </Button>
            </div>
          </div>
        </aside>
      )}

      <Dialog
        isOpen={preferencesModalOpen}
        onClose={onClosePreferences}
        titleId="cookie-preferences-title"
        maxWidthClass="max-w-lg"
        closeLabel="Close cookie preferences"
      >
        <div className="p-5 sm:p-6 space-y-4">
          <div className="space-y-1 pr-8">
            <span className="text-xs font-semibold uppercase tracking-wider text-accent block">
              Privacy Controls
            </span>
            <h2 id="cookie-preferences-title" className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
              Cookie Preferences
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
              Choose which categories of cookies and browser storage BesideShop may save. Non-essential categories remain off unless you turn them on.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="p-3.5 rounded-xl bg-surface-soft border border-line flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-sm font-bold text-ink">Strictly necessary</div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Required for site security, core navigation, and saving your cookie consent selection. Cannot be turned off.
                </p>
              </div>
              <StatusBadge tone="neutral" label="Always on" />
            </div>

            <div className="p-3.5 rounded-xl bg-surface border border-line flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <label htmlFor="cookie-pref-toggle" className="text-sm font-bold text-ink block cursor-pointer">
                  Preferences
                </label>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Remembers interface choices such as your preferred display theme across visits.
                </p>
              </div>
              <input
                id="cookie-pref-toggle"
                type="checkbox"
                checked={draftPreferences}
                onChange={(e) => setDraftPreferences(e.target.checked)}
                className="mt-1 h-5 w-5 rounded border-line-strong accent-brand cursor-pointer flex-shrink-0"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-surface border border-line flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <label htmlFor="cookie-analytics-toggle" className="text-sm font-bold text-ink block cursor-pointer">
                  Analytics
                </label>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Helps us measure page load reliability and aggregate usage so we can improve the sourcing experience. No analytics run unless enabled.
                </p>
              </div>
              <input
                id="cookie-analytics-toggle"
                type="checkbox"
                checked={draftAnalytics}
                onChange={(e) => setDraftAnalytics(e.target.checked)}
                className="mt-1 h-5 w-5 rounded border-line-strong accent-brand cursor-pointer flex-shrink-0"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-line flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
            <Button variant="secondary" onClick={handleRejectNonEssential}>
              Reject optional
            </Button>
            <div className="flex flex-col sm:flex-row gap-2">
              <Button variant="ghost" className="border border-line" onClick={handleSaveCustom}>
                Save choices
              </Button>
              <Button variant="primary" onClick={handleAcceptAll}>
                Accept all
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
    </>
  );
};
