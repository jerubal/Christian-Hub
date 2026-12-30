import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportClientError } from '../lib/observability';

interface State {
  hasError: boolean;
  safeMessage: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { hasError: false, safeMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      safeMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    reportClientError(`ErrorBoundary:${info.componentStack?.slice(0, 80) ?? ''}`, error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 bg-canvas p-6 text-center text-primary">
          <h1 className="text-xl font-bold">Something went wrong</h1>
          <p className="text-sm text-secondary">
            Your offline notes and highlights remain safely stored on this device.
          </p>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink"
          >
            Reload Christian Society Hub
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}
