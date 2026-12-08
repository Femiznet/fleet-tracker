'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { Check, ChevronDown, ListFilter, Search } from 'lucide-react';
import { ClearFieldButton } from '@/components/ClearFieldButton';
import type { ActionResult } from '@/actions/action-result';
import { listTrucksAction } from '@/actions/trucks';
import type {
  MovementListItem,
  MovementListPage,
} from '@/generated/movements-feature';
import { movementListActionResponseSchema } from '@/lib/movements/movement-response-schemas';
import {
  useMovementFormDraftHydration,
  useMovementFormDraftStore,
  type HistoryStatusFilter,
  type MovementTypeFilter,
} from '@/stores/movement-form-drafts';
import {
  formatMovementTimestamp,
  getMovementStatusLabel,
  getMovementTypeLabel,
  getStatusBadgeClasses,
} from './movement-ui';
import { subscribeToFleetDataChanges } from '@/lib/events/fleet-data-events';

const PAGE_SIZE = 25;
const FLEET_DATA_REFRESH_INTERVAL_MS = 30_000;

type MovementHistoryQuery = {
  limit: number;
  offset: number;
  search?: string;
  truckId?: string;
  type?: Exclude<MovementTypeFilter, 'all'>;
  status?: Exclude<HistoryStatusFilter, 'all'>;
  fromDate?: string;
  toDate?: string;
};

async function fetchMovementHistory(
  query: MovementHistoryQuery,
): Promise<ActionResult<MovementListPage>> {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) searchParams.set(key, String(value));
  }

  const response = await fetch(
    `/api/movements/history?${searchParams.toString()}`,
    { cache: 'no-store' },
  );
  const payload: unknown = await response.json();
  const result = movementListActionResponseSchema.safeParse(payload);

  if (!result.success || (!response.ok && result.data.success)) {
    throw new Error('Received an invalid movement history response.');
  }

  return result.data;
}

const movementTypeOptions: {
  value: MovementTypeFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All types' },
  { value: 'dispatch', label: getMovementTypeLabel('dispatch') },
  { value: 'service', label: getMovementTypeLabel('service') },
  { value: 'others', label: getMovementTypeLabel('others') },
  { value: 'pickup', label: getMovementTypeLabel('pickup') },
];

const historyStatusOptions: {
  value: HistoryStatusFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Canceled' },
];

function getHistoryDateIn(movement: MovementListItem): Date | null {
  if (movement.status !== 'completed') return null;

  const inboundArrival = movement.trips.find(
    (trip) => trip.direction === 'inbound' && trip.status === 'arrived',
  )?.arrivedAt;

  return inboundArrival ?? movement.closedAt;
}

function getSkidInStateLabel(state: MovementListItem['skidInState']) {
  switch (state) {
    case 'empty':
      return 'Empty';
    case 'loaded':
      return 'Loaded';
    case 'loading':
      return 'Loading';
    case 'on_hold':
      return 'On hold';
    default:
      return 'Not recorded';
  }
}

function ReportField({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 ${className}`}
    >
      <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--brand)]">
        {label}
      </dt>
      <dd className="mt-1 break-words text-[15px] font-semibold leading-5 text-[var(--fg)]">
        {children}
      </dd>
    </div>
  );
}

export function MovementHistoryView() {
  const hasHydrated = useMovementFormDraftHydration();
  const historyFilters = useMovementFormDraftStore(
    (state) => state.historyFilters,
  );
  const updateHistoryFilters = useMovementFormDraftStore(
    (state) => state.updateHistoryFilters,
  );
  const hydrationError = useMovementFormDraftStore(
    (state) => state.hydrationError,
  );
  const { search, type, status, fromDate, toDate } = historyFilters;
  const truckId = historyFilters.truckId ?? '';
  const setSearch = (search: string) => updateHistoryFilters({ search });
  const setTruckId = (truckId: string) => updateHistoryFilters({ truckId });
  const setType = (type: MovementTypeFilter) => updateHistoryFilters({ type });
  const setStatus = (status: HistoryStatusFilter) =>
    updateHistoryFilters({ status });
  const setFromDate = (fromDate: string) => updateHistoryFilters({ fromDate });
  const setToDate = (toDate: string) => updateHistoryFilters({ toDate });
  const [items, setItems] = useState<MovementListItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [vehicles, setVehicles] = useState<{ id: string; truckNum: string }[]>(
    [],
  );
  const [vehiclesLoading, setVehiclesLoading] = useState(true);
  const [vehiclesError, setVehiclesError] = useState<string | null>(null);
  const [vehicleQuery, setVehicleQuery] = useState('');
  const vehicleOptions = [{ id: '', truckNum: 'All vehicles' }, ...vehicles];
  const selectedVehicle = vehicleOptions.find(
    (vehicle) => vehicle.id === truckId,
  );
  const [expandedMovementId, setExpandedMovementId] = useState<string | null>(
    null,
  );
  const requestVersion = useRef(0);
  const expandedCardRef = useRef<HTMLElement | null>(null);

  function beginFilterChange() {
    requestVersion.current += 1;
    setLoading(true);
    setError(null);
    setItems([]);
    setOffset(0);
    setPageNumber(1);
    setNextOffset(null);
    setExpandedMovementId(null);
  }

  function changePage(nextPageOffset: number, nextPageNumber: number) {
    requestVersion.current += 1;
    setLoading(true);
    setError(null);
    setItems([]);
    setOffset(nextPageOffset);
    setPageNumber(nextPageNumber);
    setNextOffset(null);
    setExpandedMovementId(null);
  }

  function clearFilters() {
    beginFilterChange();
    setSearch('');
    setTruckId('');
    setType('all');
    setStatus('all');
    setFromDate('');
    setToDate('');
  }

  const hasFilters =
    search.trim().length > 0 ||
    truckId.length > 0 ||
    type !== 'all' ||
    status !== 'all' ||
    fromDate.length > 0 ||
    toDate.length > 0;
  const invalidDateRange = Boolean(fromDate && toDate && fromDate > toDate);
  const dateRangeLabel =
    fromDate && toDate
      ? `${fromDate} – ${toDate}`
      : fromDate
        ? `From ${fromDate}`
        : toDate
          ? `Through ${toDate}`
          : 'Any date';

  useEffect(() => {
    if (!hasHydrated || invalidDateRange) return;

    function refreshWhenReady() {
      if (document.visibilityState !== 'visible') return;
      setLoading(true);
      setError(null);
      setRetryCount((count) => count + 1);
    }

    const unsubscribe = subscribeToFleetDataChanges(refreshWhenReady);
    const refreshInterval = window.setInterval(
      refreshWhenReady,
      FLEET_DATA_REFRESH_INTERVAL_MS,
    );
    window.addEventListener('focus', refreshWhenReady);

    return () => {
      unsubscribe();
      window.clearInterval(refreshInterval);
      window.removeEventListener('focus', refreshWhenReady);
    };
  }, [hasHydrated, invalidDateRange]);

  useEffect(() => {
    let active = true;

    void listTrucksAction()
      .then((result) => {
        if (!active) return;
        if (!result.success) {
          setVehiclesError(result.error.error);
          return;
        }
        setVehicles(
          result.data.map((truck) => ({
            id: truck.id,
            truckNum: truck.truckNum,
          })),
        );
      })
      .catch((caught: unknown) => {
        if (active) {
          setVehiclesError(
            caught instanceof Error
              ? caught.message
              : 'Could not load vehicles.',
          );
        }
      })
      .finally(() => {
        if (active) setVehiclesLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const version = ++requestVersion.current;
    const normalizedSearch = search.trim();

    if (!hasHydrated) return;
    if (invalidDateRange) return;

    const timeout = window.setTimeout(
      async () => {
        try {
          const result = await fetchMovementHistory({
            limit: PAGE_SIZE,
            offset,
            ...(normalizedSearch ? { search: normalizedSearch } : {}),
            ...(truckId ? { truckId } : {}),
            ...(type !== 'all' ? { type } : {}),
            ...(status !== 'all' ? { status } : {}),
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
          });

          if (!active || version !== requestVersion.current) return;

          if (!result.success) {
            setItems([]);
            setNextOffset(null);
            setError(result.error.error);
            return;
          }

          setItems(result.data.items);
          setNextOffset(result.data.nextOffset);
          setError(null);
        } catch (caught) {
          if (active && version === requestVersion.current) {
            setItems([]);
            setNextOffset(null);
            setError(
              caught instanceof Error
                ? caught.message
                : 'Could not load movement history.',
            );
          }
        } finally {
          if (active && version === requestVersion.current) {
            setLoading(false);
          }
        }
      },
      normalizedSearch ? 250 : 0,
    );

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [
    fromDate,
    hasHydrated,
    invalidDateRange,
    offset,
    retryCount,
    search,
    status,
    truckId,
    toDate,
    type,
  ]);

  useEffect(() => {
    if (!expandedMovementId) return;

    function handleOutsideClick(event: MouseEvent) {
      const card = expandedCardRef.current;
      if (
        card &&
        event.target instanceof Node &&
        !card.contains(event.target)
      ) {
        setExpandedMovementId(null);
      }
    }

    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [expandedMovementId]);

  if (!hasHydrated) {
    return (
      <section
        aria-live="polite"
        className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--muted)] shadow-sm"
      >
        Restoring saved filters…
      </section>
    );
  }

  return (
    <section
      aria-labelledby="movement-history-title"
      className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-lg shadow-[color-mix(in_srgb,var(--brand)_7%,transparent)] sm:p-6"
    >
      <div className="mb-5 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
          <ListFilter aria-hidden="true" size={19} />
        </span>
        <div>
          <h2
            id="movement-history-title"
            className="text-xl font-bold tracking-tight"
          >
            Movement history
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Choose a vehicle to review its completed or canceled movements.
          </p>
        </div>
      </div>

      {vehiclesError && (
        <p role="alert" className="mt-2 text-sm text-[var(--critical)]">
          Could not load the vehicle filter: {vehiclesError}
        </p>
      )}

      {hydrationError && (
        <p role="alert" className="mb-3 text-sm text-[var(--critical)]">
          {hydrationError}
        </p>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]">
            <ListFilter aria-hidden="true" size={15} />
          </span>
          <div>
            <h3 className="text-sm font-bold">Filter records</h3>
            <p className="text-xs text-[var(--muted)]">
              Search by truck or customer, or narrow by vehicle and date.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-7">
          <div className="col-span-2 grid gap-1.5 text-sm font-medium sm:col-span-3 lg:col-span-2 xl:col-span-2">
            <label htmlFor="movement-history-search">Truck or customer</label>
            <div className="relative">
              <input
                id="movement-history-search"
                type="search"
                value={search}
                onChange={(event) => {
                  beginFilterChange();
                  setSearch(event.target.value);
                }}
                placeholder="Search movements"
                className="min-h-10 w-full appearance-none rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)] [&::-webkit-search-cancel-button]:hidden"
              />
              {search.length > 0 && (
                <ClearFieldButton
                  label="Clear search"
                  className="right-1 top-1/2 -translate-y-1/2"
                  onClick={() => {
                    beginFilterChange();
                    setSearch('');
                  }}
                />
              )}
            </div>
          </div>

          <div className="col-span-2 grid min-w-0 gap-1.5 text-sm font-medium sm:col-span-1">
            <label htmlFor="movement-history-vehicle">Vehicle</label>
            <Autocomplete.Root
              items={vehicleOptions}
              value={
                vehicleQuery || (truckId ? selectedVehicle?.truckNum : '') || ''
              }
              itemToStringValue={(vehicle) => vehicle.truckNum}
              disabled={vehiclesLoading || Boolean(vehiclesError)}
              onValueChange={(value, eventDetails) => {
                if (eventDetails.reason === 'item-press') {
                  const selected = vehicleOptions.find(
                    (vehicle) => vehicle.truckNum === value,
                  );
                  beginFilterChange();
                  setTruckId(selected?.id ?? '');
                  setVehicleQuery('');
                  return;
                }

                setVehicleQuery(value);
                if (truckId) {
                  beginFilterChange();
                  setTruckId('');
                }
              }}
            >
              <div className="relative">
                <Autocomplete.Trigger className="flex min-h-10 w-full items-center rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-1.5 pr-10 text-sm transition-all hover:border-[var(--brand)]/60 focus-within:ring-2 focus-within:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60">
                  <Search
                    aria-hidden="true"
                    size={16}
                    className="mr-2 shrink-0 text-[var(--muted)]"
                  />
                  <Autocomplete.InputGroup className="w-full">
                    <Autocomplete.Input
                      id="movement-history-vehicle"
                      placeholder={
                        vehiclesLoading
                          ? 'Loading vehicles…'
                          : 'Search or choose a vehicle'
                      }
                      className="w-full bg-transparent text-[var(--fg)] outline-none placeholder:text-[var(--muted)]"
                    />
                  </Autocomplete.InputGroup>
                </Autocomplete.Trigger>
                {(vehicleQuery || truckId) && (
                  <ClearFieldButton
                    label="Clear vehicle filter"
                    stopPropagation
                    className="right-1 top-1/2 -translate-y-1/2"
                    onClick={() => {
                      if (truckId) beginFilterChange();
                      setTruckId('');
                      setVehicleQuery('');
                    }}
                  />
                )}
              </div>
              <Autocomplete.Portal>
                <Autocomplete.Positioner side="bottom" sideOffset={4}>
                  <Autocomplete.Popup className="z-50 max-h-64 w-[var(--anchor-width)] overflow-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--fg)] shadow-xl">
                    <Autocomplete.List>
                      {(vehicle: { id: string; truckNum: string }) => (
                        <Autocomplete.Item
                          key={vehicle.id}
                          value={vehicle}
                          className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-none transition-colors hover:bg-[var(--surface)] focus:bg-[var(--surface)] data-[active]:bg-[var(--surface)]"
                        >
                          <span>{vehicle.truckNum}</span>
                          {vehicle.id === truckId && (
                            <Check
                              aria-hidden="true"
                              size={16}
                              className="text-[var(--brand)]"
                            />
                          )}
                        </Autocomplete.Item>
                      )}
                    </Autocomplete.List>
                    <Autocomplete.Empty className="px-3 py-2.5 text-sm text-[var(--muted)]">
                      No vehicles found.
                    </Autocomplete.Empty>
                  </Autocomplete.Popup>
                </Autocomplete.Positioner>
              </Autocomplete.Portal>
            </Autocomplete.Root>
          </div>

          <div className="grid min-w-0 gap-1.5 text-sm font-medium">
            <label htmlFor="movement-history-type">Type</label>
            <div className="relative">
              <select
                id="movement-history-type"
                value={type}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    (value === 'all' ||
                      value === 'dispatch' ||
                      value === 'service' ||
                      value === 'others' ||
                      value === 'pickup') &&
                    value !== type
                  ) {
                    beginFilterChange();
                    setType(value);
                  }
                }}
                className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm text-[var(--fg)]"
              >
                {movementTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {type !== 'all' && (
                <ClearFieldButton
                  label="Clear type filter"
                  className="right-1 top-1/2 -translate-y-1/2"
                  onClick={() => {
                    beginFilterChange();
                    setType('all');
                  }}
                />
              )}
            </div>
          </div>

          <div className="grid min-w-0 gap-1.5 text-sm font-medium">
            <label htmlFor="movement-history-status">Status</label>
            <div className="relative">
              <select
                id="movement-history-status"
                value={status}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    (value === 'all' ||
                      value === 'completed' ||
                      value === 'cancelled') &&
                    value !== status
                  ) {
                    beginFilterChange();
                    setStatus(value);
                  }
                }}
                className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm text-[var(--fg)]"
              >
                {historyStatusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {status !== 'all' && (
                <ClearFieldButton
                  label="Clear status filter"
                  className="right-1 top-1/2 -translate-y-1/2"
                  onClick={() => {
                    beginFilterChange();
                    setStatus('all');
                  }}
                />
              )}
            </div>
          </div>

          <div className="col-span-2 grid min-w-0 gap-1.5 text-sm font-medium sm:col-span-3 lg:col-span-1 xl:col-span-2">
            <span
              id="movement-history-date-range-label"
              className="text-sm font-medium"
            >
              Date range
            </span>
            <details className="group relative min-w-0">
              <summary
                aria-labelledby="movement-history-date-range-label"
                aria-invalid={invalidDateRange}
                className="flex min-h-10 w-full cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-left text-sm font-normal text-[var(--fg)] marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] [&::-webkit-details-marker]:hidden"
              >
                <span className="truncate">{dateRangeLabel}</span>
                <ChevronDown
                  aria-hidden="true"
                  size={16}
                  className="shrink-0 transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="absolute left-1/2 top-full z-40 mt-1 w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xl sm:left-auto sm:right-0 sm:translate-x-0">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid min-w-0 gap-1.5">
                    <label
                      htmlFor="movement-history-from-date"
                      className="text-xs font-semibold"
                    >
                      From
                    </label>
                    <input
                      id="movement-history-from-date"
                      type="date"
                      value={fromDate}
                      aria-invalid={invalidDateRange}
                      onChange={(event) => {
                        beginFilterChange();
                        setFromDate(event.target.value);
                      }}
                      className="min-h-10 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-2 text-sm font-normal text-[var(--fg)]"
                    />
                  </div>
                  <div className="grid min-w-0 gap-1.5">
                    <label
                      htmlFor="movement-history-to-date"
                      className="text-xs font-semibold"
                    >
                      Through
                    </label>
                    <input
                      id="movement-history-to-date"
                      type="date"
                      value={toDate}
                      aria-invalid={invalidDateRange}
                      onChange={(event) => {
                        beginFilterChange();
                        setToDate(event.target.value);
                      }}
                      className="min-h-10 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-2 text-sm font-normal text-[var(--fg)]"
                    />
                  </div>
                </div>
                {(fromDate || toDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      beginFilterChange();
                      setFromDate('');
                      setToDate('');
                    }}
                    className="mt-3 rounded-lg px-2 py-1 text-sm font-semibold text-[var(--brand)] hover:bg-[var(--surface)]"
                  >
                    Clear date range
                  </button>
                )}
              </div>
            </details>
          </div>
        </div>
      </div>

      {invalidDateRange && (
        <p role="alert" className="mt-2 text-sm text-[var(--critical)]">
          Start date must be on or before end date.
        </p>
      )}

      {hasFilters && (
        <button
          type="button"
          onClick={clearFilters}
          className="mt-3 min-h-9 cursor-pointer rounded-lg px-2 text-sm font-medium text-[var(--brand)] transition-colors hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98]"
        >
          Clear filters
        </button>
      )}

      <div className="mt-4 grid gap-2">
        {invalidDateRange ? null : loading ? (
          <p
            aria-live="polite"
            className="py-6 text-center text-sm text-[var(--muted)]"
          >
            Loading movement history…
          </p>
        ) : invalidDateRange ? null : error ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4 text-sm"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="mt-2 min-h-9 cursor-pointer rounded-lg px-2 font-medium text-[var(--brand)] hover:bg-[var(--bg)]"
            >
              Try again
            </button>
          </div>
        ) : items.length === 0 ? (
          <div
            aria-live="polite"
            className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-10 text-center"
          >
            <h3 className="font-medium">
              {hasFilters ? 'No movements found' : 'No movement history yet'}
            </h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {hasFilters
                ? 'Try changing or clearing your filters.'
                : 'Completed or canceled movements will appear here.'}
            </p>
          </div>
        ) : (
          items.map((movement) => {
            const dateIn = getHistoryDateIn(movement);
            const isExpanded = expandedMovementId === movement.id;
            const detailsId = `movement-history-details-${movement.id}`;

            return (
              <article
                key={movement.id}
                ref={isExpanded ? expandedCardRef : undefined}
                className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:p-4"
              >
                <button
                  type="button"
                  aria-label={`${movement.truck.truckNum}, ${getMovementTypeLabel(movement.type)}, ${movement.customer?.name ?? 'no customer'}, ${getMovementStatusLabel(movement.status)}. ${isExpanded ? 'Hide' : 'Show'} report details.`}
                  aria-expanded={isExpanded}
                  aria-controls={detailsId}
                  onClick={() =>
                    setExpandedMovementId(isExpanded ? null : movement.id)
                  }
                  className="flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-[var(--brand-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.99]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center justify-between gap-3">
                      <h3 className="truncate text-base font-bold tracking-tight">
                        {movement.truck.truckNum}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(movement.status)}`}
                      >
                        {getMovementStatusLabel(movement.status)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-[var(--fg)]">
                      {getMovementTypeLabel(movement.type)} ·{' '}
                      {movement.customer?.name ?? 'No customer'}
                    </p>
                    <time
                      dateTime={movement.startedAt.toISOString()}
                      className="mt-1 block text-xs text-[var(--muted)]"
                    >
                      {formatMovementTimestamp(movement.startedAt)}
                    </time>
                  </div>
                  <ChevronDown
                    aria-hidden="true"
                    size={17}
                    className={`shrink-0 text-[var(--muted)] transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                  />
                </button>

                <div
                  id={detailsId}
                  hidden={!isExpanded}
                  className="mt-2 border-t border-[var(--border)] px-2 pt-4"
                >
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                    <ReportField
                      label="Customer"
                      className="col-span-2 sm:col-span-4"
                    >
                      {movement.customer?.name ?? '—'}
                    </ReportField>
                    <ReportField label="Skid out">
                      {movement.skidOut?.skidNum ?? '—'}
                    </ReportField>
                    <ReportField label="Skid in">
                      {movement.skidIn?.skidNum ?? '—'}
                    </ReportField>
                    <ReportField label="Date out">
                      <time dateTime={movement.startedAt.toISOString()}>
                        {formatMovementTimestamp(movement.startedAt)}
                      </time>
                    </ReportField>
                    <ReportField label="Date in">
                      {dateIn ? (
                        <time dateTime={dateIn.toISOString()}>
                          {formatMovementTimestamp(dateIn)}
                        </time>
                      ) : (
                        '—'
                      )}
                    </ReportField>
                  </dl>

                  {(movement.note || movement.completionNote) && (
                    <div className="mt-3 grid gap-2">
                      {movement.note && (
                        <div className="rounded-xl border border-[var(--brand)]/20 bg-[var(--brand-soft)] p-3">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                            Movement note
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--fg)]">
                            {movement.note}
                          </p>
                        </div>
                      )}
                      {movement.completionNote && (
                        <div className="rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)] p-3">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                            Return note
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--fg)]">
                            {movement.completionNote}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {(movement.skidIn || movement.cancellationReason) && (
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--border)] pt-3">
                      {movement.skidIn && (
                        <ReportField label="Skid in state">
                          {getSkidInStateLabel(movement.skidInState)}
                        </ReportField>
                      )}
                      {movement.cancellationReason && (
                        <ReportField
                          label="Cancellation reason"
                          className="col-span-2"
                        >
                          {movement.cancellationReason}
                        </ReportField>
                      )}
                    </dl>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {items.length > 0 && !loading && !error && (
        <nav
          aria-label="Movement history pages"
          className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2"
        >
          <button
            type="button"
            disabled={offset === 0}
            onClick={() =>
              changePage(Math.max(0, offset - PAGE_SIZE), pageNumber - 1)
            }
            className="min-h-10 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-medium transition-colors hover:bg-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-sm text-[var(--muted)]">Page {pageNumber}</span>
          <button
            type="button"
            disabled={nextOffset === null}
            onClick={() => {
              if (nextOffset !== null) {
                changePage(nextOffset, pageNumber + 1);
              }
            }}
            className="min-h-10 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-medium transition-colors hover:bg-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
