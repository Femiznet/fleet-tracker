import { Suspense } from 'react';
import { ActiveMovementsView } from './ActiveMovementsView';
import { MovementHistoryView } from './MovementHistoryView';
import { MovementWorkspaceNavigation } from './MovementWorkspaceNavigation';

type MovementPageSearchParams = Promise<{
  view?: string | string[];
  movementId?: string | string[];
}>;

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
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Movement workspace
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Movements
          </h1>
          <p className="mt-1.5 text-sm text-[var(--muted)]">
            Monitor active trips and review vehicle history.
          </p>
        </header>

        <MovementWorkspaceNavigation activeSection={selectedView} />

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
