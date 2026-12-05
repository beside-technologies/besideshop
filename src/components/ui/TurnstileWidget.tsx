import React, { useEffect, useRef, useState } from 'react';
import {
  TURNSTILE_SCRIPT_URL,
  getTurnstileSiteKey,
} from '../../lib/turnstile.ts';

interface TurnstileRenderOptions {
  sitekey: string;
  action?: string;
  theme?: 'light' | 'dark' | 'auto';
  appearance?: 'always' | 'execute' | 'interaction-only';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Turnstile')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Failed to load Cloudflare Turnstile script.'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

interface TurnstileWidgetProps {
  action: string;
  resetKey?: number;
  onTokenChange: (token: string | null) => void;
  onError?: (message: string) => void;
}

/**
 * Renders Cloudflare Turnstile in 'interaction-only' mode so real human users
 * experience zero visual clutter or click friction unless Cloudflare detects
 * automated traffic. When VITE_TURNSTILE_SITE_KEY is unset, renders nothing
 * and loads zero external scripts.
 */
export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  action,
  resetKey = 0,
  onTokenChange,
  onError,
}) => {
  const siteKey = getTurnstileSiteKey();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const onErrorRef = useRef(onError);
  const [loadFailed, setLoadFailed] = useState(false);

  onTokenChangeRef.current = onTokenChange;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!siteKey) return;

    let cancelled = false;

    const mountWidget = async () => {
      try {
        await loadTurnstileScript();
        if (cancelled || !containerRef.current || !window.turnstile) return;

        setLoadFailed(false);
        const widgetId = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: 'auto',
          appearance: 'interaction-only',
          callback: (token: string) => {
            onTokenChangeRef.current(token);
          },
          'expired-callback': () => {
            onTokenChangeRef.current(null);
            if (widgetIdRef.current && window.turnstile) {
              window.turnstile.reset(widgetIdRef.current);
            }
          },
          'error-callback': () => {
            onTokenChangeRef.current(null);
            onErrorRef.current?.(
              'Security verification could not complete. Please refresh or try again.'
            );
          },
        });
        widgetIdRef.current = widgetId;
      } catch {
        if (!cancelled) {
          setLoadFailed(true);
          onTokenChangeRef.current(null);
          onErrorRef.current?.(
            'Unable to load security verification on this network. Please retry in a moment.'
          );
        }
      }
    };

    void mountWidget();

    return () => {
      cancelled = true;
      onTokenChangeRef.current(null);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors if container is already detached
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (!siteKey || resetKey === 0) return;
    onTokenChangeRef.current(null);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors on unmounted widget
      }
    }
  }, [siteKey, resetKey]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className="space-y-1">
      <div ref={containerRef} />
      {loadFailed && (
        <p className="text-[11px] text-ink-muted">
          Security check could not load. Check your connection and reload the page.
        </p>
      )}
    </div>
  );
};
