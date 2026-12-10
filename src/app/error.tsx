'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCw } from 'lucide-react';

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error('Route rendering failed', error);
  }, [error]);

  const digest =
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof error.digest === 'string'
      ? error.digest
      : null;

  return (
    <main className="grid min-h-[60dvh] place-items-center px-4 py-12 text-[var(--fg)]">
      <section
        role="alert"
        className="w-full max-w-lg rounded-3xl border border-[var(--critical)]/30 bg-[var(--card)] p-6 text-center shadow-sm sm:p-8"
      >
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--critical)]/10 text-[var(--critical)]">
          <AlertTriangle aria-hidden="true" size={27} />
        </span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-[var(--critical)]">
          Something went wrong
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          This page couldn’t load
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          Try loading the page again. If the problem continues, return to the
          dashboard and try again later.
        </p>
        {digest ? (
          <p className="mt-3 text-xs text-[var(--muted)]">
            Reference: <code>{digest}</code>
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={retry}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-bold text-[var(--brand-foreground)] transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <RotateCw aria-hidden="true" size={16} />
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            Back to dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
