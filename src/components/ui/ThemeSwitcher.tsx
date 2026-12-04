import React from 'react';
import { Monitor, Sun, Moon } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.tsx';
import { ThemePreference } from '../../lib/theme.ts';

interface ThemeSwitcherProps {
  compact?: boolean;
  inverse?: boolean;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  compact = false,
  inverse = false,
}) => {
  const { preference, resolvedTheme, setPreference } = useTheme();

  const systemIsDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  // Cycle all 3 modes cleanly while guaranteeing the first click from System flips immediately.
  const order: ThemePreference[] = systemIsDark
    ? ['auto', 'light', 'dark']
    : ['auto', 'dark', 'light'];
  const currentIdx = order.indexOf(preference);
  const nextPreference = order[(currentIdx + 1) % order.length];

  const currentLabel =
    preference === 'auto'
      ? `System (${resolvedTheme})`
      : preference === 'light'
        ? 'Light'
        : 'Dark';

  const nextLabel =
    nextPreference === 'auto'
      ? 'System'
      : nextPreference === 'light'
        ? 'Light'
        : 'Dark';

  const accessibleLabel = `Theme: ${currentLabel}. Switch to ${nextLabel}`;

  const sizeClass = compact ? 'h-10 w-10' : 'h-11 w-11';
  const surfaceClass = inverse
    ? 'bg-inverse-surface border-inverse-border text-inverse-ink hover:bg-inverse-border'
    : 'bg-surface-soft border-line text-ink hover:bg-surface-subtle';

  return (
    <button
      type="button"
      onClick={() => setPreference(nextPreference)}
      aria-label={accessibleLabel}
      title={accessibleLabel}
      data-theme-pref={preference}
      className={`${sizeClass} inline-flex items-center justify-center rounded-xl border transition-colors flex-shrink-0 ${surfaceClass}`}
    >
      {preference === 'auto' && <Monitor className="w-4 h-4" aria-hidden="true" />}
      {preference === 'light' && <Sun className="w-4 h-4" aria-hidden="true" />}
      {preference === 'dark' && <Moon className="w-4 h-4" aria-hidden="true" />}
    </button>
  );
};

export const ThemeCycleButton = ThemeSwitcher;
