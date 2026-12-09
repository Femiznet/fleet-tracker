'use client';

import { useMemo, useState, useTransition, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clock3,
  Gauge,
  Package,
  RefreshCcw,
  Search,
  Truck,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/lib/toasts';
import type {
  CustomerUpdateSummary,
  CustomerUpdatesResult,
} from '@/lib/customer-updates/types';
import type { ActionResult } from '@/actions/action-result';

const emptyData: CustomerUpdatesResult = { customers: [], updateCount: 0 };

function formatReceivedAt(value: string | null) {
  if (!value) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatRemaining(hours: number | null) {
  if (hours === null) return 'Unavailable';
  if (hours <= 0) return 'At or below 25 bar';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 24) return `${hours.toFixed(1)} hr`;
  return `${(hours / 24).toFixed(1)} days`;
}

function statusTone(summary: CustomerUpdateSummary) {
  const status = summary.latest.status;
  const hours = summary.remainingHours;
  if (status === 'failed') return 'text-[var(--critical)] border-[var(--critical)]/30';
  if (status === 'needs_review') return 'text-[var(--warning)] border-[var(--warning)]/30';
  if (hours !== null && hours <= 6) return 'text-[var(--critical)] border-[var(--critical)]/30';
  if (hours !== null && hours <= 24) return 'text-[var(--warning)] border-[var(--warning)]/30';
  return 'text-[var(--success)] border-[var(--success)]/30';
}

export function CustomerUpdatesModule({
  initialData = emptyData,
  initialError = null,
  listAction,
  markViewedAction,
}: {
  initialData?: CustomerUpdatesResult;
  initialError?: string | null;
  listAction: () => Promise<ActionResult<CustomerUpdatesResult>>;
  markViewedAction: (input: unknown) => Promise<ActionResult<{ customerId: string }>>;
}) {
  const [data, setData] = useState(initialData);
  const [error, setError] = useState(initialError);
  const [isLoading, setIsLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(initialData.customers[0]?.customerId ?? '');

  const selected = data.customers.find((item) => item.customerId === selectedId) ?? data.customers[0] ?? null;

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return data.customers;
    return data.customers.filter((customer) =>
      [customer.customerName, customer.location]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(query)),
    );
  }, [data.customers, search]);

  async function load() {
    setIsLoading(true);
    setError(null);
    const result = await listAction();
    if (!result.success) {
      setError(result.error.error);
    } else {
      setData(result.data);
      setSelectedId((current) =>
        result.data.customers.some((item) => item.customerId === current)
          ? current
          : (result.data.customers[0]?.customerId ?? ''),
      );
    }
    setIsLoading(false);
  }

  function markViewed(customer: CustomerUpdateSummary) {
    startTransition(async () => {
      const result = await markViewedAction({ customerId: customer.customerId });
      if (!result.success) {
        showToast('error', result.error.error);
        return;
      }
      setData((current) => ({
        ...current,
        customers: current.customers.map((item) =>
          item.customerId === customer.customerId
            ? {
                ...item,
                hasUnreadUpdate: false,
                latest: { ...item.latest, reviewStatus: 'approved' },
                history: item.history.map((history) =>
                  history.reviewStatus === 'pending'
                    ? { ...history, reviewStatus: 'approved' as const }
                    : history,
                ),
              }
            : item,
        ),
      }));
      showToast('success', `Updates for ${customer.customerName} marked viewed.`);
    });
  }

  if (isLoading) {
    return (
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4">
        <p className="text-sm text-[var(--muted)]">{error}</p>
        <button type="button" onClick={() => void load()} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold">
          <RefreshCcw aria-hidden="true" size={16} /> Retry
        </button>
      </div>
    );
  }

  if (data.customers.length === 0) {
    return (
      <div className="grid min-h-64 place-items-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--card)] p-6 text-center">
        <div>
          <Gauge aria-hidden="true" size={28} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-3 font-bold">No customer updates yet</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Parsed WhatsApp updates will appear here by customer.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm sm:p-4">
        <div className="flex items-center justify-between gap-3 px-1 pb-3">
          <div>
            <h2 className="font-bold">Customer flow</h2>
            <p className="text-xs text-[var(--muted)]">{data.updateCount} updates received</p>
          </div>
          <button type="button" onClick={() => void load()} aria-label="Refresh customer updates" className="grid size-10 place-items-center rounded-lg border border-[var(--border)]">
            <RefreshCcw aria-hidden="true" size={16} />
          </button>
        </div>

        <label className="relative block">
          <span className="sr-only">Search customers</span>
          <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer" className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] pl-9 pr-3 text-sm" />
        </label>

        {visible.length === 0 ? (
          <p className="mt-3 rounded-md bg-[var(--surface)] p-3 text-sm text-[var(--muted)]">No matching customers.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {visible.map((customer) => (
              <li key={customer.customerId}>
                <button type="button" onClick={() => setSelectedId(customer.customerId)} className={`flex w-full items-center gap-3 py-3 text-left ${selected?.customerId === customer.customerId ? 'text-[var(--brand)]' : 'text-[var(--fg)]'}`}>
                  <span className="relative grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--surface)]">
                    <Gauge aria-hidden="true" size={18} />
                    {customer.hasUnreadUpdate ? <span aria-label="New update" className="absolute -right-1 -top-1 size-3 rounded-full bg-[var(--critical)] ring-2 ring-[var(--card)]" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{customer.customerName}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">{formatRemaining(customer.remainingHours)} remaining</span>
                  </span>
                  <ChevronRight aria-hidden="true" size={16} className="shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selected ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight">{selected.customerName}</h2>
                {selected.hasUnreadUpdate ? <span className="size-2.5 rounded-full bg-[var(--critical)]" aria-label="New update" /> : null}
              </div>
              <p className="mt-1 text-sm text-[var(--muted)]">{selected.location ?? 'Location unavailable'} · Updated {formatReceivedAt(selected.latest.receivedAt)}</p>
            </div>
            {selected.hasUnreadUpdate ? (
              <button type="button" disabled={isPending} onClick={() => markViewed(selected)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold">
                <Check aria-hidden="true" size={16} /> Mark viewed
              </button>
            ) : null}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricTile icon={<Gauge size={18} />} label="Pressure" value={selected.pressure === null ? 'Unavailable' : `${selected.pressure} bar`} tone={statusTone(selected)} />
            <MetricTile icon={<Clock3 size={18} />} label="Flow rate" value={selected.flowRate === null ? 'Unavailable' : `${selected.flowRate} SCM/h`} />
            <MetricTile icon={<Clock3 size={18} />} label="Time remaining" value={formatRemaining(selected.remainingHours)} tone={statusTone(selected)} />
            <MetricTile icon={<Truck size={18} />} label="Available trucks" value={selected.latest.data?.availabletrucks.count?.toString() ?? (selected.latest.data?.availabletrucks.plates.length ? `${selected.latest.data.availabletrucks.plates.length} listed` : 'Unavailable')} />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <AssetList icon={<Package size={17} />} label="Skids in use" values={selected.latest.data?.PRMS.flatMap((prms) => prms.skidinuse) ?? []} />
            <AssetList icon={<Package size={17} />} label="Standby skids" values={selected.latest.data?.standbyskid ?? []} />
            <AssetList icon={<Package size={17} />} label="Empty skids" values={selected.latest.data?.emptyskid ?? []} />
            <AssetList icon={<Truck size={17} />} label="Truck plates" values={selected.latest.data?.availabletrucks.plates ?? []} />
          </div>

          {selected.latest.status !== 'ok' ? (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/5 p-3 text-sm">
              <AlertTriangle aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-[var(--warning)]" />
              <div><p className="font-semibold">Update needs attention</p><p className="mt-1 text-[var(--muted)]">{selected.latest.warnings.join(', ') || 'No parser warnings supplied.'}</p></div>
            </div>
          ) : null}

          <details className="mt-4 rounded-lg border border-[var(--border)]">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Latest source message</summary>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap border-t border-[var(--border)] p-4 text-xs leading-5 text-[var(--muted)]">{selected.latest.text}</pre>
          </details>

          {selected.history.length > 1 ? (
            <details className="mt-3 rounded-lg border border-[var(--border)]">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Update history · {selected.history.length}</summary>
              <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {selected.history.map((item) => (
                  <li key={item.processedId} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div><p className="text-sm font-semibold">{formatReceivedAt(item.receivedAt)}</p><p className="mt-1 text-xs text-[var(--muted)]">{item.status}{item.warnings.length ? ` · ${item.warnings.join(', ')}` : ''}</p></div>
                    {item.reviewStatus === 'pending' ? <span className="mt-1 size-2 shrink-0 rounded-full bg-[var(--critical)]" aria-label="Unread" /> : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function MetricTile({ icon, label, value, tone = '' }: { icon: ReactNode; label: string; value: string; tone?: string }) {
  return (
    <article className={`min-w-0 rounded-lg border p-3 ${tone}`}>
      <div className="flex items-center gap-2 text-[var(--muted)]">{icon}<p className="text-xs font-semibold">{label}</p></div>
      <p className="mt-2 truncate text-lg font-bold">{value}</p>
    </article>
  );
}

function AssetList({ icon, label, values }: { icon: ReactNode; label: string; values: string[] }) {
  const unique = [...new Set(values.filter(Boolean))];
  return (
    <article className="min-w-0 rounded-lg border border-[var(--border)] p-3">
      <div className="flex items-center gap-2 text-[var(--muted)]">{icon}<p className="text-xs font-semibold">{label}</p></div>
      <p className="mt-2 text-sm font-bold">{unique.length ? unique.join(', ') : 'None reported'}</p>
    </article>
  );
}
