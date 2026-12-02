import { Suspense } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, Factory } from 'lucide-react';
import { getPlantStatusAction } from '@/actions/plant-status';
import { listDispatchSkidsAction } from '@/actions/skids';
import PlantStatusClient from './PlantStatusClient';

export default function PlantStatusPage() {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1600px]">
        <header className="mb-4 flex items-start justify-between gap-3 sm:mb-5 sm:items-center sm:gap-6">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
              Operations
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-4xl">
              <Factory
                aria-hidden="true"
                size={24}
                className="shrink-0 sm:size-[30px]"
              />
              Plant status
            </h1>
            <p className="mt-1.5 hidden max-w-prose text-xs text-[var(--muted)] sm:block sm:text-sm">
              Update what is at the plant and prepare the current WhatsApp
              report.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-sm font-semibold shadow-sm transition hover:border-[var(--brand)]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:size-auto sm:w-fit sm:px-4"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            <span className="sr-only sm:not-sr-only">Home</span>
          </Link>
        </header>

        <Suspense
          fallback={
            <section
              aria-live="polite"
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)] shadow-md"
            >
              Loading plant status…
            </section>
          }
        >
          <PlantStatusContent />
        </Suspense>
      </div>
    </main>
  );
}

async function PlantStatusContent() {
  const [dashboardResult, dispatchSkidsResult] = await Promise.all([
    getPlantStatusAction(),
    listDispatchSkidsAction(),
  ]);

  return (
    <>
      {!dashboardResult.success ? (
        <section
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-[var(--critical)]/40 bg-[var(--card)] p-5 text-sm shadow-md"
        >
          <AlertCircle
            aria-hidden="true"
            size={19}
            className="mt-0.5 shrink-0 text-[var(--critical)]"
          />
          <div>
            <h2 className="font-bold">Plant status could not be loaded</h2>
            <p className="mt-1 text-[var(--muted)]">
              {dashboardResult.error.error}
            </p>
          </div>
        </section>
      ) : (
        <PlantStatusClient
          initialData={dashboardResult.data}
          initialDispatchSkids={
            dispatchSkidsResult.success ? dispatchSkidsResult.data : []
          }
          initialDispatchError={
            dispatchSkidsResult.success ? null : dispatchSkidsResult.error.error
          }
        />
      )}
    </>
  );
}
