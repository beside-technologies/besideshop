import { useEffect, useRef, useState } from 'react';

interface UseAutoplayTabsOptions {
  count: number;
  intervalMs?: number;
}

/**
 * Runs one autoplay cycle through a tabbed showcase once in view.
 * - Stops permanently when the user selects a tab or interacts with a CTA.
 * - Pauses while hovered, focused within, off-screen, or when the browser tab is hidden.
 * - Respects prefers-reduced-motion: reduce.
 * - Exposes no visible play/pause controls per marketing site guidelines.
 */
export function useAutoplayTabs({ count, intervalMs = 4500 }: UseAutoplayTabsOptions) {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [inView, setInView] = useState(false);
  const [holding, setHolding] = useState(false);
  const [docHidden, setDocHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [autoplayEnabled, setAutoplayEnabled] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          setInView(entries[0].isIntersecting);
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleVisibility = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    if (!autoplayEnabled || !inView || holding || docHidden || count <= 1) {
      return;
    }

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => {
        if (prev >= count - 1) {
          setAutoplayEnabled(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [autoplayEnabled, inView, holding, docHidden, count, intervalMs, activeIndex]);

  const selectIndex = (idx: number) => {
    setAutoplayEnabled(false);
    setActiveIndex(Math.max(0, Math.min(count - 1, idx)));
  };

  const pauseMotion = !inView || docHidden;

  const containerHandlers = {
    onMouseEnter: () => setHolding(true),
    onMouseLeave: () => setHolding(false),
    onFocusCapture: () => setHolding(true),
    onBlurCapture: (e: React.FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setHolding(false);
      }
    },
  };

  return {
    sectionRef,
    activeIndex,
    selectIndex,
    pauseMotion,
    containerHandlers,
  };
}
