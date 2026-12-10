import Link from 'next/link';
import { ArrowUpRight, ClipboardCheck, Factory, Truck } from 'lucide-react';
import { getPlantStatusAction } from '@/actions/plant-status';
import { listActiveMovementsAction } from '@/actions/movements';
import { getYardAuditSummaryAction } from '@/actions/skids';

function WidgetError({ title, message }: { title: string; message: string }) {
  return (
    <section
      role="alert"
      className="flex min-h-56 flex-col items-start justify-center rounded-3xl border border-[var(--critical)]/30 bg-[var(--card)] p-5 shadow-sm"
    >
      <p className="text-sm font-bold text-[var(--critical)]">{title}</p>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{message}</p>
      <form action="/" method="get" className="mt-4">
        <button
          type="submit"
          className="inline-flex min-h-10 items-center rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          Retry
        </button>
      </form>
    </section>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail?: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)]/70 bg-[var(--surface)] p-3">
      <p className="text-xs font-medium text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight">
        {value.toLocaleString()}
      </p>
      {detail ? (
        <p className="mt-1 text-xs text-[var(--muted)]">{detail}</p>
      ) : null}
    </div>
  );
}

export async function ActiveMovementsWidget() {
  const result = await listActiveMovementsAction({ limit: 5, offset: 0 });

  if (!result.success) {
    return (
      <WidgetError
        title="Active movements unavailable"
        message={result.error.error}
      />
    );
  }

  const { items, nextOffset } = result.data;

  return (
    <section className="min-h-56 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[var(--brand)]">
            <Truck aria-hidden="true" size={18} />
            <p className="text-xs font-bold uppercase tracking-[0.14em]">
              Live work
            </p>
          </div>
          <h2 className="mt-1 text-lg font-bold tracking-tight">
            Active movements
          </h2>
        </div>
        <Link
          href="/movements"
          className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[var(--brand)] transition-colors hover:bg-[var(--brand-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          View all
          <ArrowUpRight aria-hidden="true" size={16} />
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-[var(--border)] px-4 py-6 text-center">
          <p className="text-sm font-semibold">No active movements</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            New dispatches and pickups will appear here.
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--border)]/70">
          {items.map((movement) => {
            const latestTrip = movement.trips[movement.trips.length - 1];
            const destination =
              latestTrip?.destination ??
              movement.customer?.name ??
              'Destination not set';
            const startedAt = new Intl.DateTimeFormat('en-NG', {
              timeZone: 'Africa/Lagos',
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(movement.startedAt);

            return (
              <li
                key={movement.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {movement.truck.truckNum}
                    <span className="font-normal text-[var(--muted)]">
                      {' '}
                      · {destination}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {movement.type} · Started {startedAt}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-semibold capitalize text-[var(--brand)]">
                  In progress
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {nextOffset !== null ? (
        <p className="mt-3 text-xs text-[var(--muted)]">
          Showing the latest {items.length} movements.
        </p>
      ) : null}
    </section>
  );
}

export async function YardAuditWidget() {
  const result = await getYardAuditSummaryAction();

  if (!result.success) {
    return (
      <WidgetError
        title="Yard summary unavailable"
        message={result.error.error}
      />
    );
  }

  const { allNonTransit, confirmed, pending, inTransit } = result.data;

  return (
    <section className="min-h-56 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2 text-[var(--brand)]">
        <ClipboardCheck aria-hidden="true" size={18} />
        <p className="text-xs font-bold uppercase tracking-[0.14em]">
          Yard audit
        </p>
      </div>
      <div className="mt-1 flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight">Skid locations</h2>
        <Link
          href="/yard-audit"
          aria-label="Open yard audit"
          className="grid size-9 shrink-0 place-items-center rounded-lg text-[var(--brand)] transition-colors hover:bg-[var(--brand-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <ArrowUpRight aria-hidden="true" size={17} />
        </Link>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Metric label="Pending verification" value={pending} />
        <Metric label="Confirmed in plant" value={confirmed} />
        <Metric label="In transit" value={inTransit} />
        <Metric label="Non-transit skids" value={allNonTransit} />
      </div>
    </section>
  );
}

export async function PlantOperationsWidget() {
  const result = await getPlantStatusAction();

  if (!result.success) {
    return (
      <WidgetError
        title="Plant summary unavailable"
        message={result.error.error}
      />
    );
  }

  const { dailyDispatchSummary, plantSkids, plantTrucks, plantStatus } =
    result.data;

  return (
    <section className="min-h-56 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2 text-[var(--brand)]">
        <Factory aria-hidden="true" size={18} />
        <p className="text-xs font-bold uppercase tracking-[0.14em]">
          Plant operations
        </p>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-lg font-bold tracking-tight">Today at a glance</h2>
        <time
          dateTime={dailyDispatchSummary.date}
          className="text-xs text-[var(--muted)]"
        >
          {dailyDispatchSummary.date}
        </time>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Metric
          label="Skids dispatched"
          value={dailyDispatchSummary.totalSkidsDispatched}
          detail={`${dailyDispatchSummary.companySkidsDispatched} company
          ${dailyDispatchSummary.customerSkidsDispatched} customer`}
        />
        <Metric
          label="Customers served"
          value={dailyDispatchSummary.customersServed}
        />
        <Metric label="Skids at plant" value={plantSkids.length} />
        <Metric label="Trucks at plant" value={plantTrucks.length} />
      </div>
      <p className="mt-3 text-xs text-[var(--muted)]">
        {plantStatus
          ? 'Plant status report is available.'
          : 'No plant status report has been recorded yet.'}
      </p>
    </section>
  );
}
