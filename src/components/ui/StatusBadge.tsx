import React from 'react';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

interface StatusBadgeProps {
  tone?: StatusTone;
  label: string;
}

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: 'status-neutral',
  info: 'status-info',
  success: 'status-success',
  warning: 'status-warning',
  danger: 'status-danger',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ tone = 'neutral', label }) => {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-xl border text-xs font-semibold leading-none whitespace-nowrap ${TONE_CLASS[tone]}`}
    >
      {label}
    </span>
  );
};
