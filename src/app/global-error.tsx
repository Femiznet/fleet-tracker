'use client';

import './global.css';
import { useEffect } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error('Root layout rendering failed', error);
  }, [error]);

  const digest =
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof error.digest === 'string'
      ? error.digest
      : null;

  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--bg)] text-[var(--fg)] antialiased">
        <main className="grid min-h-screen place-items-center px-4 py-12">
          <section
            role="alert"
            className="w-full max-w-lg rounded-3xl border border-[var(--critical)]/30 bg-[var(--card)] p-6 text-center shadow-sm sm:p-8"
          >
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--critical)]/10 text-[var(--critical)]">
              <AlertTriangle aria-hidden="true" size={27} />
            </span>
            <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-[var(--critical)]">
              Fleet Tracker
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              The application hit a problem
            </h1>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              Reload this application to try again.
            </p>
            {digest ? (
              <p className="mt-3 text-xs text-[var(--muted)]">
                Reference: <code>{digest}</code>
              </p>
            ) : null}
            <button
              type="button"
              onClick={retry}
              className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-bold text-[var(--brand-foreground)] transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <RotateCw aria-hidden="true" size={16} />
              Reload application
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
