import { useCallback, useEffect, useRef, useState } from 'react';

interface UseAutoplayTabsOptions {
  count: number;
  intervalMs?: number;
}

/**
 * Runs a continuous autoplay loop through a tabbed showcase while in view.
 * - Hovering never pauses the loop so animations keep flowing naturally while browsing.
 * - Clicking a different tab/blade switches to it and pauses; clicking the active tab/blade
 *   or clicking the showcase again toggles pause/resume cleanly.
 * - Automatically pauses off-screen or when the browser tab is hidden, and respects
 *   prefers-reduced-motion: reduce.
 */
export function useAutoplayTabs({
  count,
  intervalMs = 4500,
}: UseAutoplayTabsOptions) {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [inView, setInView] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [docHidden, setDocHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [reducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const remainingMsRef = useRef(intervalMs);
  const lastIndexRef = useRef(0);

  useEffect(() => {
    if (lastIndexRef.current !== activeIndex) {
      lastIndexRef.current = activeIndex;
      remainingMsRef.current = intervalMs;
    }
  }, [activeIndex, intervalMs]);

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
      { threshold: 0.15 }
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
    if (reducedMotion || userPaused || !inView || docHidden || count <= 1) {
      return;
    }

    const startedAt = Date.now();
    const waitMs = Math.max(150, remainingMsRef.current);
    let fired = false;

    const timer = window.setTimeout(() => {
      fired = true;
      remainingMsRef.current = intervalMs;
      setActiveIndex((prev) => (prev + 1) % count);
    }, waitMs);

    return () => {
      window.clearTimeout(timer);
      if (!fired) {
        const elapsed = Date.now() - startedAt;
        remainingMsRef.current = Math.max(150, waitMs - elapsed);
      }
    };
  }, [reducedMotion, userPaused, inView, docHidden, count, intervalMs, activeIndex]);

  const selectIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(count - 1, idx));
      if (clamped === lastIndexRef.current) {
        // Second click on the active tab/blade resumes (or pauses if currently running)
        setUserPaused((prev) => {
          const nextPaused = !prev;
          if (!nextPaused) {
            remainingMsRef.current = intervalMs;
          }
          return nextPaused;
        });
      } else {
        remainingMsRef.current = intervalMs;
        setActiveIndex(clamped);
        setUserPaused(true);
      }
    },
    [count, intervalMs]
  );

  const togglePause = useCallback(() => {
    setUserPaused((prev) => {
      const nextPaused = !prev;
      if (!nextPaused) {
        remainingMsRef.current = intervalMs;
      }
      return nextPaused;
    });
  }, [intervalMs]);

  const pause = useCallback(() => {
    setUserPaused(true);
  }, []);

  const isAutoplaying = !reducedMotion && !userPaused;
  const pauseMotion = reducedMotion || !inView || docHidden || userPaused;

  const containerHandlers = {
    onClick: () => togglePause(),
  };

  return {
    sectionRef,
    activeIndex,
    selectIndex,
    togglePause,
    pause,
    isAutoplaying,
    isUserPaused: userPaused,
    pauseMotion,
    containerHandlers,
  };
}
