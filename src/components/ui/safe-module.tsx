'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';

export type SafeModuleProps = {
  children: ReactNode;
  fallback?: ReactNode;
  silentFail?: boolean;
};

export class SafeModule extends Component<
  SafeModuleProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('SafeModule contained a render error', error, info);
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.silentFail) return null;
      return (
        this.props.fallback ?? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4 text-sm text-[var(--muted)]"
          >
            This section could not be displayed.
          </div>
        )
      );
    }

    return this.props.children;
  }
}
