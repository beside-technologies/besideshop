import React from 'react';
import { RefreshCw } from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { Button } from './Button.tsx';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('BesideShop ErrorBoundary caught error:', error, info.componentStack);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-bg text-ink flex items-center justify-center p-6">
          <div
            role="alert"
            className="max-w-md w-full bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-5 text-center"
          >
            <div className="flex justify-center">
              <BrandLogo className="h-9 w-auto" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-bold text-ink tracking-tight">
                Something went wrong
              </h1>
              <p className="text-sm text-ink-muted leading-relaxed">
                This screen ran into an unexpected error. Your account data is safe. Reload the page or return to the BesideShop homepage.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Button
                type="button"
                variant="primary"
                onClick={() => window.location.reload()}
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload page</span>
              </Button>
              <a
                href="/"
                className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-xl border border-line-strong bg-surface-soft text-sm font-bold text-ink hover:bg-surface-subtle transition-colors"
              >
                Return home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
