'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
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
  CustomerUpdateHistoryEntry,
  CustomerUpdateHistoryResult,
  CustomerUpdateSummary,
  CustomerUpdatesResult,
} from '@/lib/customer-updates/types';
import type { ActionResult } from '@/actions/action-result';

const emptyData: CustomerUpdatesResult = { customers: [], updateCount: 0 };
const HISTORY_PAGE_SIZE = 20;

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
  const status = summary.latest?.status ?? 'ok';
  const hours = summary.remainingHours;
  if (status === 'failed')
    return 'text-[var(--critical)] border-[var(--critical)]/30';
  if (status === 'needs_review')
    return 'text-[var(--warning)] border-[var(--warning)]/30';
  if (hours !== null && hours <= 6)
    return 'text-[var(--critical)] border-[var(--critical)]/30';
  if (hours !== null && hours <= 24)
    return 'text-[var(--warning)] border-[var(--warning)]/30';
  return 'text-[var(--success)] border-[var(--success)]/30';
}

export function CustomerUpdatesModule({
  listAction,
  historyAction,
  markViewedAction,
}: {
  listAction: () => Promise<ActionResult<CustomerUpdatesResult>>;
  historyAction: (
    input: unknown,
  ) => Promise<ActionResult<CustomerUpdateHistoryResult>>;
  markViewedAction: (
    input: unknown,
  ) => Promise<ActionResult<{ customerId: string }>>;
}) {
  const [data, setData] = useState(emptyData);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [markViewedId, setMarkViewedId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState('');
  const [historyDate, setHistoryDate] = useState('');
  const [historyTime, setHistoryTime] = useState('');
  const [historyNewestFirst, setHistoryNewestFirst] = useState(true);
  const [selectedId, setSelectedId] = useState('');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<
    CustomerUpdateHistoryEntry[]
  >([]);
  const [historyNextOffset, setHistoryNextOffset] = useState<number | null>(
    null,
  );
  const [historyTotalCount, setHistoryTotalCount] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRetryCount, setHistoryRetryCount] = useState(0);
  const [historyDataKey, setHistoryDataKey] = useState('');
  const [historyErrorKey, setHistoryErrorKey] = useState('');
  const historyRequestVersion = useRef(0);

  const selected =
    data.customers.find((item) => item.customerId === selectedId) ??
    data.customers[0] ??
    null;
  const selectedCustomerId = selected?.customerId;
  const selectedHistoryCount = selected?.historyCount;
  const historyQueryKey = [
    selectedCustomerId,
    historyDate,
    historyTime,
    historyNewestFirst ? 'newest' : 'oldest',
  ].join('|');

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return data.customers;
    return data.customers.filter((customer) =>
      [customer.customerName, customer.location]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(query)),
    );
  }, [data.customers, search]);

  const filteredHistory = useMemo(
    () => (historyDataKey === historyQueryKey ? historyItems : []),
    [historyDataKey, historyItems, historyQueryKey],
  );
  const currentHistoryError =
    historyErrorKey === historyQueryKey ? historyError : null;
  const isHistoryLoading =
    Boolean(selected?.historyCount) &&
    (historyLoading || (filteredHistory.length === 0 && !currentHistoryError));
  const historyCountLabel =
    historyDataKey === historyQueryKey
      ? historyTotalCount
      : (selected?.historyCount ?? 0);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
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
        setHasLoaded(true);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Failed to load customer updates.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [listAction]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  useEffect(() => {
    if (!selectedCustomerId || !selectedHistoryCount) return;

    let active = true;
    const requestVersion = ++historyRequestVersion.current;
    const timeout = window.setTimeout(() => {
      setHistoryLoading(true);
      setHistoryError(null);
      setHistoryItems([]);
      setHistoryNextOffset(null);
      setHistoryTotalCount(0);

      void historyAction({
        customerId: selectedCustomerId,
        limit: HISTORY_PAGE_SIZE,
        offset: 0,
        order: historyNewestFirst ? 'newest' : 'oldest',
        date: historyDate || undefined,
        time: historyTime || undefined,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
        .then((result) => {
          if (!active || requestVersion !== historyRequestVersion.current)
            return;
          if (!result.success) {
            setHistoryError(result.error.error);
            setHistoryErrorKey(historyQueryKey);
            return;
          }
          setHistoryItems(result.data.items);
          setHistoryNextOffset(result.data.nextOffset);
          setHistoryTotalCount(result.data.totalCount);
          setHistoryDataKey(historyQueryKey);
        })
        .catch((caught: unknown) => {
          if (active && requestVersion === historyRequestVersion.current) {
            setHistoryError(
              caught instanceof Error
                ? caught.message
                : 'Failed to load customer update history.',
            );
            setHistoryErrorKey(historyQueryKey);
          }
        })
        .finally(() => {
          if (active && requestVersion === historyRequestVersion.current) {
            setHistoryLoading(false);
          }
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [
    historyAction,
    historyDate,
    historyNewestFirst,
    historyQueryKey,
    historyRetryCount,
    historyTime,
    selectedCustomerId,
    selectedHistoryCount,
  ]);

  async function loadMoreHistory() {
    if (!selected || historyNextOffset === null || historyLoading) return;
    const requestVersion = historyRequestVersion.current;
    setHistoryLoading(true);
    setHistoryError(null);

    try {
      const result = await historyAction({
        customerId: selected.customerId,
        limit: HISTORY_PAGE_SIZE,
        offset: historyNextOffset,
        order: historyNewestFirst ? 'newest' : 'oldest',
        date: historyDate || undefined,
        time: historyTime || undefined,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (requestVersion !== historyRequestVersion.current) return;
      if (!result.success) {
        setHistoryError(result.error.error);
        setHistoryErrorKey(historyQueryKey);
        return;
      }
      setHistoryItems((current) => [...current, ...result.data.items]);
      setHistoryNextOffset(result.data.nextOffset);
      setHistoryTotalCount(result.data.totalCount);
    } catch (caught) {
      if (requestVersion === historyRequestVersion.current) {
        setHistoryError(
          caught instanceof Error
            ? caught.message
            : 'Failed to load customer update history.',
        );
        setHistoryErrorKey(historyQueryKey);
      }
    } finally {
      if (requestVersion === historyRequestVersion.current) {
        setHistoryLoading(false);
      }
    }
  }

  function markViewed(customer: CustomerUpdateSummary) {
    setMarkViewedId(customer.customerId);
    startTransition(async () => {
      const result = await markViewedAction({
        customerId: customer.customerId,
      });
      if (!result.success) {
        setMarkViewedId(null);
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
                latest: item.latest
                  ? { ...item.latest, reviewStatus: 'approved' }
                  : null,
              }
            : item,
        ),
      }));
      setHistoryItems((current) =>
        current.map((history) =>
          history.reviewStatus === 'pending'
            ? { ...history, reviewStatus: 'approved' as const }
            : history,
        ),
      );
      setMarkViewedId(null);
      showToast(
        'success',
        `Updates for ${customer.customerName} marked viewed.`,
      );
    });
  }

  if (isLoading && !hasLoaded) {
    return (
      <div
        role="status"
        aria-label="Loading customer updates"
        className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]"
      >
        <Skeleton className="min-h-[28rem] w-full" />
        <Skeleton className="min-h-[28rem] w-full" />
      </div>
    );
  }

  if (error && !hasLoaded) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4"
      >
        <p className="text-sm text-[var(--muted)]">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
        >
          <RefreshCcw aria-hidden="true" size={16} /> Retry
        </button>
      </div>
    );
  }

  if (data.customers.length === 0) {
    return (
      <div className="grid min-h-64 place-items-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--card)] p-6 text-center">
        <div>
          <Gauge
            aria-hidden="true"
            size={28}
            className="mx-auto text-[var(--muted)]"
          />
          <h2 className="mt-3 font-bold">No active customers configured</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Add or activate a customer to see it here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm lg:col-span-2"
        >
          <p className="text-[var(--muted)]">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
          >
            <RefreshCcw aria-hidden="true" size={16} /> Retry
          </button>
        </div>
      ) : null}
      <section
        className={`${mobileDetailOpen ? 'hidden lg:block' : 'block'} rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm sm:p-4`}
      >
        <div className="flex items-center justify-between gap-3 px-1 pb-3">
          <div>
            <h2 className="font-bold">Customer flow</h2>
            <p className="text-xs text-[var(--muted)]">
              {data.updateCount} updates received
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            aria-label="Refresh customer updates"
            className="grid size-10 place-items-center rounded-lg border border-[var(--border)]"
          >
            <RefreshCcw aria-hidden="true" size={16} />
          </button>
        </div>

        <label className="relative block">
          <span className="sr-only">Search customers</span>
          <Search
            aria-hidden="true"
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search customer"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] pl-9 pr-3 text-sm"
          />
        </label>

        {visible.length === 0 ? (
          <p className="mt-3 rounded-md bg-[var(--surface)] p-3 text-sm text-[var(--muted)]">
            No matching customers.
          </p>
        ) : (
          <ul className="mt-3 max-h-[60dvh] divide-y divide-[var(--border)] overflow-y-auto lg:max-h-[calc(100dvh-15rem)]">
            {visible.map((customer) => (
              <li key={customer.customerId}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(customer.customerId);
                    setMobileDetailOpen(true);
                  }}
                  className={`flex w-full items-center gap-3 py-3 text-left ${selected?.customerId === customer.customerId ? 'text-[var(--brand)]' : 'text-[var(--fg)]'}`}
                >
                  <span className="relative grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--surface)]">
                    <Gauge aria-hidden="true" size={18} />
                    {customer.hasUnreadUpdate ? (
                      <span
                        aria-label="New update"
                        className="absolute -right-1 -top-1 size-3 rounded-full bg-[var(--critical)] ring-2 ring-[var(--card)]"
                      />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">
                      {customer.customerName}
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">
                      {formatRemaining(customer.remainingHours)} remaining
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    size={16}
                    className="shrink-0"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selected ? (
        <section
          className={`${mobileDetailOpen ? 'block' : 'hidden lg:block'} rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5`}
        >
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            className="mb-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold lg:hidden"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            All customers
          </button>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight">
                  {selected.customerName}
                </h2>
                {selected.hasUnreadUpdate ? (
                  <span
                    className="size-2.5 rounded-full bg-[var(--critical)]"
                    aria-label="New update"
                  />
                ) : null}
              </div>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {selected.location ?? 'Location unavailable'} ·{' '}
                {selected.latest
                  ? `Updated ${formatReceivedAt(selected.latest.receivedAt)}`
                  : 'No updates received'}
              </p>
            </div>
            {selected.hasUnreadUpdate ? (
              <button
                type="button"
                disabled={isPending && markViewedId === selected.customerId}
                onClick={() => markViewed(selected)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
              >
                <Check aria-hidden="true" size={16} />{' '}
                {isPending && markViewedId === selected.customerId
                  ? 'Marking viewed…'
                  : 'Mark viewed'}
              </button>
            ) : null}
          </div>

          {!selected.latest ? (
            <div className="mt-5 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center">
              <Gauge
                aria-hidden="true"
                size={24}
                className="mx-auto text-[var(--muted)]"
              />
              <h3 className="mt-2 font-bold">
                This customer has no updates yet
              </h3>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Customer pressure, flow, skids, trucks, and time remaining will
                appear after the first parsed update.
              </p>
            </div>
          ) : null}

          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricTile
              icon={<Gauge size={18} />}
              label="Pressure"
              value={
                selected.pressure === null
                  ? 'Unavailable'
                  : `${selected.pressure} bar`
              }
              tone={statusTone(selected)}
            />
            <MetricTile
              icon={<Clock3 size={18} />}
              label="Flow rate"
              value={
                selected.flowRate === null
                  ? 'Unavailable'
                  : `${selected.flowRate} SCM/h`
              }
            />
            <MetricTile
              icon={<Clock3 size={18} />}
              label="Time remaining"
              value={formatRemaining(selected.remainingHours)}
              tone={statusTone(selected)}
            />
            <MetricTile
              icon={<Truck size={18} />}
              label="Available trucks"
              value={
                selected.latest?.data?.availabletrucks.count?.toString() ??
                (selected.latest?.data?.availabletrucks.plates.length
                  ? `${selected.latest.data.availabletrucks.plates.length} listed`
                  : 'Unavailable')
              }
            />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <AssetList
              icon={<Package size={17} />}
              label="Skids in use"
              values={
                selected.latest?.data?.PRMS.flatMap((prms) => prms.skidinuse) ??
                []
              }
            />
            <AssetList
              icon={<Package size={17} />}
              label="Standby skids"
              values={selected.latest?.data?.standbyskid ?? []}
            />
            <AssetList
              icon={<Package size={17} />}
              label="Empty skids"
              values={selected.latest?.data?.emptyskid ?? []}
            />
            <AssetList
              icon={<Truck size={17} />}
              label="Truck plates"
              values={selected.latest?.data?.availabletrucks.plates ?? []}
            />
          </div>

          {selected.latest && selected.latest.status !== 'ok' ? (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/5 p-3 text-sm">
              <AlertTriangle
                aria-hidden="true"
                size={17}
                className="mt-0.5 shrink-0 text-[var(--warning)]"
              />
              <div>
                <p className="font-semibold">Update needs attention</p>
                <p className="mt-1 text-[var(--muted)]">
                  {selected.latest.warnings.join(', ') ||
                    'No parser warnings supplied.'}
                </p>
              </div>
            </div>
          ) : null}

          {selected.latest ? (
            <details className="mt-4 rounded-lg border border-[var(--border)]">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
                Latest source message
              </summary>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap border-t border-[var(--border)] p-4 text-xs leading-5 text-[var(--muted)]">
                {selected.latest.text}
              </pre>
            </details>
          ) : null}

          {selected.historyCount > 0 ? (
            <section className="mt-3 rounded-lg border border-[var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <h3 className="text-sm font-semibold">
                    Update history · {historyCountLabel}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {filteredHistory.length} loaded
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryNewestFirst((value) => !value)}
                  className="min-h-9 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold"
                >
                  {historyNewestFirst ? 'Newest first' : 'Oldest first'}
                </button>
              </div>
              <div className="grid gap-2 border-t border-[var(--border)] p-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Date
                  <input
                    type="date"
                    value={historyDate}
                    onChange={(event) => setHistoryDate(event.target.value)}
                    className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-normal"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Time
                  <input
                    type="time"
                    value={historyTime}
                    onChange={(event) => setHistoryTime(event.target.value)}
                    className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-normal"
                  />
                </label>
              </div>
              {currentHistoryError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] p-4 text-sm"
                >
                  <p className="text-[var(--muted)]">{currentHistoryError}</p>
                  <button
                    type="button"
                    onClick={() => setHistoryRetryCount((count) => count + 1)}
                    className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 font-semibold"
                  >
                    <RefreshCcw aria-hidden="true" size={15} /> Retry
                  </button>
                </div>
              ) : isHistoryLoading ? (
                <div
                  role="status"
                  aria-label="Loading customer update history"
                  className="grid gap-3 border-t border-[var(--border)] p-4"
                >
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="grid gap-2">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-56" />
                    </div>
                  ))}
                </div>
              ) : filteredHistory.length === 0 ? (
                <p className="border-t border-[var(--border)] p-4 text-sm text-[var(--muted)]">
                  No updates match the selected date and time.
                </p>
              ) : (
                <>
                  <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                    {filteredHistory.map((item) => (
                      <li
                        key={item.processedId}
                        className="flex items-start justify-between gap-3 px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-semibold">
                            {formatReceivedAt(item.receivedAt)}
                          </p>
                          <p className="mt-1 text-xs text-[var(--muted)]">
                            {item.status}
                            {item.warnings.length
                              ? ` · ${item.warnings.join(', ')}`
                              : ''}
                          </p>
                        </div>
                        {item.reviewStatus === 'pending' ? (
                          <span
                            className="mt-1 size-2 shrink-0 rounded-full bg-[var(--critical)]"
                            aria-label="Unread"
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {historyNextOffset !== null ? (
                    <div className="border-t border-[var(--border)] p-3 text-center">
                      <button
                        type="button"
                        disabled={historyLoading}
                        onClick={() => void loadMoreHistory()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold disabled:opacity-60"
                      >
                        {historyLoading ? (
                          <Skeleton className="size-4 rounded-full" />
                        ) : null}
                        {historyLoading ? 'Loading…' : 'Load more history'}
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function MetricTile({
  icon,
  label,
  value,
  tone = '',
}: {
  icon: ReactNode;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <article className={`min-w-0 rounded-lg border p-3 ${tone}`}>
      <div className="flex items-center gap-2 text-[var(--muted)]">
        {icon}
        <p className="text-xs font-semibold">{label}</p>
      </div>
      <p className="mt-2 truncate text-lg font-bold">{value}</p>
    </article>
  );
}

function AssetList({
  icon,
  label,
  values,
}: {
  icon: ReactNode;
  label: string;
  values: string[];
}) {
  const unique = [...new Set(values.filter(Boolean))];
  return (
    <article className="min-w-0 rounded-lg border border-[var(--border)] p-3">
      <div className="flex items-center gap-2 text-[var(--muted)]">
        {icon}
        <p className="text-xs font-semibold">{label}</p>
      </div>
      <p className="mt-2 text-sm font-bold">
        {unique.length ? unique.join(', ') : 'None reported'}
      </p>
    </article>
  );
}
