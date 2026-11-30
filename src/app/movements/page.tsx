import { Suspense } from 'react';
import Link from 'next/link';
import { Activity, History } from 'lucide-react';
import { FleetBrand } from '@/components/FleetBrand';
import { ActiveMovementsView } from './ActiveMovementsView';
import { MovementHistoryView } from './MovementHistoryView';

type MovementPageSearchParams = Promise<{
  view?: string | string[];
  movementId?: string | string[];
}>;

const viewOptions = [
  { value: 'active', label: 'Active', icon: Activity },
  { value: 'history', label: 'History', icon: History },
] as const;

async function MovementHub({
  searchParams,
}: {
  searchParams: MovementPageSearchParams;
}) {
  const { view: requestedView, movementId: requestedMovementId } =
    await searchParams;
  const viewValue = Array.isArray(requestedView)
    ? requestedView[0]
    : requestedView;
  const selectedView = viewValue === 'history' ? 'history' : 'active';
  const isHistory = selectedView === 'history';
  const movementId = Array.isArray(requestedMovementId)
    ? requestedMovementId[0]
    : requestedMovementId;

  return (
    <main className="min-h-screen px-4 py-6 text-[var(--fg)] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
          <FleetBrand />
          <div
            aria-hidden="true"
            className="hidden h-12 w-px bg-[var(--border)] sm:block"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
              Operations
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
              Movements
            </h1>
            <p className="mt-1.5 text-sm text-[var(--muted)]">
              Monitor active trips and review vehicle history.
            </p>
          </div>
          <Link
            href="/movements/new"
            className="inline-flex min-h-11 w-fit shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-bold text-[var(--brand-foreground)] shadow-md shadow-[color-mix(in_srgb,var(--brand)_18%,transparent)] transition-all duration-100 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98]"
          >
            <span aria-hidden="true" className="text-lg leading-none">
              +
            </span>
            New movement
          </Link>
        </header>

        <nav
          aria-label="Movement views"
          className="mb-5 inline-flex rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-sm"
        >
          {viewOptions.map((option) => {
            const isSelected = selectedView === option.value;
            const Icon = option.icon;

            return (
              <Link
                key={option.value}
                href={`/movements?view=${option.value}`}
                aria-current={isSelected ? 'page' : undefined}
                className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-all duration-100 active:scale-[0.98] ${
                  isSelected
                    ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-md shadow-[color-mix(in_srgb,var(--brand)_18%,transparent)]'
                    : 'text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]'
                }`}
              >
                <Icon aria-hidden="true" size={16} />
                {option.label}
              </Link>
            );
          })}
        </nav>

        {isHistory ? (
          <MovementHistoryView />
        ) : (
          <ActiveMovementsView initialMovementId={movementId} />
        )}
      </div>
    </main>
  );
}

export default function MovementsPage({
  searchParams,
}: {
  searchParams: MovementPageSearchParams;
}) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[var(--bg)] px-4 py-8 text-[var(--fg)] sm:px-6 sm:py-12">
          <div className="mx-auto max-w-6xl rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--muted)] shadow-md">
            Loading movements…
          </div>
        </main>
      }
    >
      <MovementHub searchParams={searchParams} />
    </Suspense>
  );
}
