import { Suspense } from 'react';
import { AlertCircle, ArrowLeft, ClipboardCheck } from 'lucide-react';
import Link from 'next/link';
import { listYardAuditSkidsAction } from '@/actions/skids';
import type { YardAuditSkid } from '@/actions/skids';
import YardAuditClient from './YardAuditClient';

export default function YardAuditPage() {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1600px]">
        <header className="mb-4 flex items-start justify-between gap-3 sm:mb-5 sm:items-center sm:gap-6">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
              Physical inventory reconciliation
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-4xl">
              <ClipboardCheck
                aria-hidden="true"
                size={24}
                className="shrink-0 sm:size-[30px]"
              />
              Yard Audit
            </h1>
            <p className="mt-1.5 hidden max-w-prose text-sm text-[var(--muted)] sm:block">
              Reset non-transit skid locations, then confirm the skids you
              physically see in the plant.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--card)] text-sm font-semibold shadow-sm transition hover:border-[var(--brand)]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            aria-label="Back to home"
          >
            <ArrowLeft aria-hidden="true" size={16} />
          </Link>
        </header>

        <Suspense
          fallback={
            <section
              aria-live="polite"
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)] shadow-sm"
            >
              Loading skid locations…
            </section>
          }
        >
          <YardAuditContent />
        </Suspense>
      </div>
    </main>
  );
}

async function YardAuditContent() {
  const result = await listYardAuditSkidsAction();

  if (!result.success) {
    return (
      <section
        role="alert"
        className="flex items-start gap-3 rounded-2xl border border-[var(--critical)]/40 bg-[var(--card)] p-5 text-sm shadow-sm"
      >
        <AlertCircle
          aria-hidden="true"
          size={19}
          className="mt-0.5 shrink-0 text-[var(--critical)]"
        />
        <div>
          <h2 className="font-bold">Yard audit could not be loaded</h2>
          <p className="mt-1 text-[var(--muted)]">{result.error.error}</p>
        </div>
      </section>
    );
  }

  return <YardAuditClient initialSkids={result.data as YardAuditSkid[]} />;
}
