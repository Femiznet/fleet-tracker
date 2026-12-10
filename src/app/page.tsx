import Link from 'next/link';
import { ArrowRight, Plus } from 'lucide-react';
import { Suspense } from 'react';
import { SafeModule } from '@/components/ui/safe-module';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ActiveMovementsWidget,
  PlantOperationsWidget,
  YardAuditWidget,
} from './DashboardWidgets';

function ActiveMovementsSkeleton() {
  return (
    <section
      aria-label="Loading active movements"
      className="min-h-72 animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5"
    >
      <Skeleton className="block h-4 w-28" />
      <Skeleton className="mt-2 block h-6 w-48" />
      <div className="mt-5 space-y-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <Skeleton className="block h-4 w-2/3" />
              <Skeleton className="mt-2 block h-3 w-1/2" />
            </div>
            <Skeleton className="block h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </section>
  );
}

function SummaryWidgetSkeleton({ label }: { label: string }) {
  return (
    <section
      aria-label={`Loading ${label}`}
      className="min-h-72 animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5"
    >
      <Skeleton className="block h-4 w-28" />
      <Skeleton className="mt-2 block h-6 w-40" />
      <div className="mt-5 grid grid-cols-2 gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="block h-20 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-4 block h-3 w-3/4" />
    </section>
  );
}

export default function HomePage() {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1600px]">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
              Fleet Tracker
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
              Operations dashboard
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--muted)] sm:text-base">
              Today’s dispatch activity, ongoing movements, and plant inventory.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/movements/new"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-bold text-[var(--brand-foreground)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <Plus aria-hidden="true" size={17} />
              New movement
            </Link>
            <Link
              href="/movements"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              Movement workspace
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </header>

        <section
          aria-label="Live operations summary"
          className="grid items-start gap-4 xl:grid-cols-3"
        >
          <div className="xl:col-span-2">
            <SafeModule fallback={<SummaryWidgetSkeleton label="movements" />}>
              <Suspense fallback={<ActiveMovementsSkeleton />}>
                <ActiveMovementsWidget />
              </Suspense>
            </SafeModule>
          </div>
          <SafeModule fallback={<SummaryWidgetSkeleton label="yard audit" />}>
            <Suspense fallback={<SummaryWidgetSkeleton label="yard audit" />}>
              <YardAuditWidget />
            </Suspense>
          </SafeModule>
          <SafeModule
            fallback={<SummaryWidgetSkeleton label="plant operations" />}
          >
            <Suspense
              fallback={<SummaryWidgetSkeleton label="plant operations" />}
            >
              <PlantOperationsWidget />
            </Suspense>
          </SafeModule>
        </section>
      </div>
    </main>
  );
}
