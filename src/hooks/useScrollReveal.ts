import { useEffect, useRef } from 'react';

export function useScrollReveal(dependency?: unknown) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const elements = Array.from(document.querySelectorAll('.reveal-init'));

    const revealInView = () => {
      const viewportBottom = window.innerHeight || 900;
      elements.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top <= viewportBottom) {
          el.classList.add('reveal-visible');
        }
      });
    };

    revealInView();

    if (typeof IntersectionObserver === 'undefined') {
      elements.forEach((el) => el.classList.add('reveal-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('reveal-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        root: null,
        rootMargin: '0px 0px -16px 0px',
        threshold: 0.01,
      }
    );

    elements.forEach((el) => {
      if (!el.classList.contains('reveal-visible')) {
        observer.observe(el);
      }
    });

    return () => {
      observer.disconnect();
    };
  }, [dependency]);

  return containerRef;
}
