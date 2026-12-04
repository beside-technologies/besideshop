import React from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import { Button } from './Button.tsx';

export const LoadingState: React.FC<{ rows?: number; label?: string }> = ({
  rows = 3,
  label = 'Loading content',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="bg-surface rounded-xl border border-line p-6 space-y-4"
    >
      <div className="h-5 w-48 rounded-xl bg-surface-subtle" />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="h-12 w-full rounded-xl bg-surface-soft border border-line" />
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
};

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionNode?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
  actionNode,
}) => {
  return (
    <div className="bg-surface rounded-xl border border-line p-8 sm:p-10 text-center space-y-3">
      <div className="w-12 h-12 rounded-xl bg-surface-soft border border-line text-ink mx-auto flex items-center justify-center">
        <Inbox className="w-5 h-5" />
      </div>
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">{description}</p>
      {actionNode ? (
        <div className="pt-2">{actionNode}</div>
      ) : actionLabel && onAction ? (
        <div className="pt-2">
          <Button onClick={onAction}>{actionLabel}</Button>
        </div>
      ) : null}
    </div>
  );
};

interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Something went wrong',
  description,
  onRetry,
}) => {
  return (
    <div
      role="alert"
      className="status-danger rounded-xl border p-6 sm:p-8 space-y-3"
    >
      <div className="flex items-center gap-2 font-bold text-base">
        <AlertCircle className="w-5 h-5 flex-shrink-0" />
        <span>{title}</span>
      </div>
      <p className="text-sm leading-relaxed">{description}</p>
      {onRetry && (
        <div className="pt-1">
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
};
