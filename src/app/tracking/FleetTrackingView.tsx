'use client';

import { useEffect, useState } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { MapPinned, Package, Search, Truck, X } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import type { ActionResult } from '@/actions/action-result';
import { subscribeToFleetDataChanges } from '@/lib/events/fleet-data-events';
import type {
  MovementLocationAssetFilter,
  MovementLocationCategory,
  MovementLocationCategoryFilter,
  MovementLocationDashboard,
  MovementLocationFilters,
  MovementLocationResultsPage,
  MovementLocationSummary,
} from '@fleet/movements';
import { Spinner } from '@/components/ui/spinner';
import { LocationFreshness } from '@/components/LocationFreshness';

const RESULTS_PER_PAGE = 10;
const FLEET_DATA_REFRESH_INTERVAL_MS = 30_000;

const categoryFilters: {
  value: MovementLocationCategoryFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All locations' },
  { value: 'plant', label: 'Plant' },
  { value: 'customer', label: 'Customer' },
  { value: 'outside_plant', label: 'Other' },
];

const assetFilters: {
  value: MovementLocationAssetFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All assets' },
  { value: 'truck', label: 'Trucks' },
  { value: 'skid', label: 'Skids' },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isMovementLocationCategory(
  value: unknown,
): value is MovementLocationCategory {
  return value === 'plant' || value === 'customer' || value === 'outside_plant';
}

function isMovementLocationSummaryPayload(
  value: unknown,
): value is Pick<MovementLocationDashboard, 'summary' | 'locations'> {
  return (
    isRecord(value) &&
    Array.isArray(value.summary) &&
    value.summary.every(
      (item: unknown) =>
        isRecord(item) &&
        isMovementLocationCategory(item.category) &&
        typeof item.truckCount === 'number' &&
        Number.isFinite(item.truckCount) &&
        typeof item.skidCount === 'number' &&
        Number.isFinite(item.skidCount),
    ) &&
    Array.isArray(value.locations) &&
    value.locations.every(
      (item: unknown) =>
        isRecord(item) &&
        typeof item.name === 'string' &&
        isMovementLocationCategory(item.category),
    )
  );
}

function isMovementLocationResultsPayload(
  value: unknown,
): value is MovementLocationResultsPage {
  return (
    isRecord(value) &&
    Array.isArray(value.results) &&
    value.results.every(
      (item: unknown) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        (item.assetType === 'truck' || item.assetType === 'skid') &&
        typeof item.assetNumber === 'string' &&
        isMovementLocationCategory(item.category) &&
        typeof item.locationName === 'string' &&
        (item.locationSource === null ||
          item.locationSource === 'gps' ||
          item.locationSource === 'manual') &&
        (item.locationUpdatedAt === null ||
          typeof item.locationUpdatedAt === 'string'),
    ) &&
    typeof value.total === 'number' &&
    Number.isFinite(value.total) &&
    typeof value.page === 'number' &&
    Number.isFinite(value.page) &&
    typeof value.pageCount === 'number' &&
    Number.isFinite(value.pageCount)
  );
}

function isLocationActionResult<T>(
  value: unknown,
  isData: (data: unknown) => data is T,
): value is ActionResult<T> {
  if (!isRecord(value)) return false;
  if (value.success === true) return isData(value.data);
  if (value.success !== false || !isRecord(value.error)) return false;

  return (
    typeof value.error.error === 'string' &&
    typeof value.error.status === 'number'
  );
}

function getAssetCounts(
  summary: MovementLocationSummary[] | undefined,
  category: MovementLocationCategoryFilter,
) {
  const counts = (summary ?? [])
    .filter((item) => category === 'all' || item.category === category)
    .reduce(
      (total, item) => ({
        truckCount: total.truckCount + item.truckCount,
        skidCount: total.skidCount + item.skidCount,
      }),
      { truckCount: 0, skidCount: 0 },
    );

  return {
    ...counts,
    total: counts.truckCount + counts.skidCount,
  };
}

function categoryDescription(category: MovementLocationCategory) {
  if (category === 'plant') return 'In plant';
  if (category === 'customer') return 'At customer station';
  return 'Outside plant';
}

export function FleetTrackingView() {
  const [dashboard, setDashboard] = useState<Pick<
    MovementLocationDashboard,
    'summary' | 'locations'
  > | null>(null);
  const [results, setResults] = useState<
    MovementLocationDashboard['results'] | null
  >(null);
  const [filters, setFilters] = useState<MovementLocationFilters>({
    searchTerm: '',
    assetType: 'all',
    category: 'all',
    locationName: '',
  });
  const [resultPage, setResultPage] = useState(0);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [resultsError, setResultsError] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [resultsLoading, setResultsLoading] = useState(true);
  const [resultTotal, setResultTotal] = useState(0);
  const [resultPageCount, setResultPageCount] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState !== 'visible') return;
      setSummaryError(null);
      setResultsError(null);
      setRefreshVersion((version) => version + 1);
    }

    const unsubscribe = subscribeToFleetDataChanges(refreshWhenVisible);
    const refreshInterval = window.setInterval(
      refreshWhenVisible,
      FLEET_DATA_REFRESH_INTERVAL_MS,
    );

    return () => {
      unsubscribe();
      window.clearInterval(refreshInterval);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timeout = setTimeout(async () => {
      setSummaryLoading(true);
      try {
        const response = await fetch(
          '/api/movements/location-summary?view=summary',
          { cache: 'no-store' },
        );
        const payload: unknown = await response.json();
        if (!active) return;
        if (
          !response.ok ||
          !isLocationActionResult(payload, isMovementLocationSummaryPayload)
        ) {
          setSummaryError(
            isRecord(payload) &&
              payload.success === false &&
              isRecord(payload.error) &&
              typeof payload.error.error === 'string'
              ? payload.error.error
              : 'Failed to load fleet summary.',
          );
          return;
        }
        if (!payload.success) {
          setSummaryError(payload.error.error);
          return;
        }
        setDashboard(payload.data);
        setSummaryError(null);
      } catch (caught) {
        if (active) {
          setSummaryError(
            caught instanceof Error
              ? caught.message
              : 'Failed to load fleet summary.',
          );
        }
      } finally {
        if (active) setSummaryLoading(false);
      }
    }, 100);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [refreshVersion]);

  useEffect(() => {
    let active = true;

    const timeout = setTimeout(async () => {
      setResultsLoading(true);
      try {
        const query = new URLSearchParams(filters);
        query.set('view', 'results');
        query.set('page', String(resultPage + 1));
        query.set('pageSize', String(RESULTS_PER_PAGE));
        const response = await fetch(
          `/api/movements/location-summary?${query}`,
          { cache: 'no-store' },
        );
        const payload: unknown = await response.json();
        if (!active) return;

        if (
          !response.ok ||
          !isLocationActionResult(payload, isMovementLocationResultsPayload)
        ) {
          const errorMessage =
            isRecord(payload) &&
            payload.success === false &&
            isRecord(payload.error) &&
            typeof payload.error.error === 'string'
              ? payload.error.error
              : 'Failed to load fleet locations.';
          throw new Error(errorMessage);
        }

        if (!payload.success) {
          setResultsError(payload.error.error);
          setResults(null);
          return;
        }

        setResults(payload.data.results);
        setResultTotal(payload.data.total);
        setResultPageCount(payload.data.pageCount);
        if (resultPage !== payload.data.page - 1) {
          setResultPage(payload.data.page - 1);
        }
        setResultsError(null);
      } catch (caught) {
        if (active) {
          setResultsError(
            caught instanceof Error
              ? caught.message
              : 'Failed to load fleet locations',
          );
          setResults(null);
        }
      } finally {
        if (active) setResultsLoading(false);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [filters, refreshVersion, resultPage]);

  function updateFilters(next: Partial<MovementLocationFilters>) {
    setFilters((current) => ({ ...current, ...next }));
    setResults(null);
    setResultsError(null);
    setResultPage(0);
  }

  function updateCategory(category: MovementLocationCategoryFilter) {
    setFilters((current) => ({
      ...current,
      category,
      locationName: '',
    }));
    setResults(null);
    setResultsError(null);
    setResultPage(0);
  }

  function clearFilters() {
    setFilters({
      searchTerm: '',
      assetType: 'all',
      category: 'all',
      locationName: '',
    });
    setResults(null);
    setResultsError(null);
    setResultPage(0);
  }

  const summary = dashboard?.summary;
  const allCounts = getAssetCounts(summary, 'all');
  const selectedLocationOptions = (dashboard?.locations ?? []).filter(
    (location) =>
      filters.category === 'all' || location.category === filters.category,
  );
  const currentResultPage = Math.min(
    resultPage,
    Math.max(0, resultPageCount - 1),
  );
  const visibleResults = results ?? [];
  const hasFilters =
    filters.searchTerm.trim() !== '' ||
    filters.assetType !== 'all' ||
    filters.category !== 'all' ||
    filters.locationName.trim() !== '';
  const isLoading = (results === null && !resultsError) || resultsLoading;

  return (
    <div className="space-y-5">
      <section
        aria-labelledby="tracking-filters-title"
        className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6"
      >
        <div className="mb-5">
          <h2 id="tracking-filters-title" className="text-lg font-bold">
            Find an asset
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Search trucks, skids, or locations, then narrow the results.
          </p>
        </div>

        <div className="grid gap-4">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {categoryFilters.map((filter) => {
              const counts = getAssetCounts(summary, filter.value);
              const selected = filters.category === filter.value;

              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateCategory(filter.value)}
                  className={`flex min-h-16 items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                    selected
                      ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                      : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--brand)]/50'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      {filter.label}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                      {summaryLoading && !summary ? (
                        <Skeleton className="mt-1 h-3 w-24" />
                      ) : (
                        <>
                          {counts.truckCount} trucks · {counts.skidCount} skids
                        </>
                      )}
                    </span>
                  </span>
                  <span className="shrink-0 text-lg font-bold">
                    {summaryLoading && !summary ? (
                      <Skeleton className="h-6 w-8" />
                    ) : (
                      counts.total
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {summaryError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 px-3 py-2.5 text-sm"
            >
              <span className="text-[var(--critical)]">
                Location summary unavailable: {summaryError}
              </span>
              <button
                type="button"
                onClick={() => setRefreshVersion((version) => version + 1)}
                className="min-h-9 shrink-0 rounded-lg border border-[var(--border)] px-3 font-semibold"
              >
                Retry
              </button>
            </div>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(13rem,0.7fr)]">
            <label
              htmlFor="fleet-tracking-search"
              className="grid min-w-0 gap-1.5 text-sm font-semibold"
            >
              Search truck, skid, or location
              <span className="relative">
                <Search
                  aria-hidden="true"
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                />
                <input
                  id="fleet-tracking-search"
                  type="search"
                  value={filters.searchTerm}
                  onChange={(event) =>
                    updateFilters({ searchTerm: event.target.value })
                  }
                  placeholder="e.g. T-25532LA or SUMAL"
                  className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] py-2 pl-9 pr-10 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)]"
                />
                {filters.searchTerm ? (
                  <button
                    type="button"
                    aria-label="Clear tracking search"
                    onClick={() => updateFilters({ searchTerm: '' })}
                    className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]"
                  >
                    <X aria-hidden="true" size={15} />
                  </button>
                ) : null}
              </span>
            </label>

            <fieldset className="grid gap-1.5">
              <legend className="text-sm font-semibold">Asset type</legend>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
                {assetFilters.map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    aria-pressed={filters.assetType === filter.value}
                    onClick={() => updateFilters({ assetType: filter.value })}
                    className={`min-h-9 rounded-lg px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                      filters.assetType === filter.value
                        ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-sm'
                        : 'text-[var(--muted)] hover:bg-[var(--card)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          {filters.category !== 'all' ? (
            <div className="grid gap-1.5 text-sm font-semibold">
              <label htmlFor="fleet-tracking-location">
                {filters.category === 'customer'
                  ? 'Customer station'
                  : filters.category === 'plant'
                    ? 'Plant location'
                    : 'Other location'}
              </label>
              <Autocomplete.Root
                items={selectedLocationOptions}
                value={filters.locationName}
                itemToStringValue={(location) => location.name}
                disabled={selectedLocationOptions.length === 0}
                onValueChange={(value) =>
                  updateFilters({ locationName: value })
                }
              >
                <div className="relative">
                  <Autocomplete.Trigger className="flex min-h-11 w-full items-center rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 pr-10 text-sm font-normal text-[var(--fg)] transition-colors focus-within:ring-2 focus-within:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60">
                    <Search
                      aria-hidden="true"
                      size={16}
                      className="mr-2 shrink-0 text-[var(--muted)]"
                    />
                    <Autocomplete.InputGroup className="w-full">
                      <Autocomplete.Input
                        id="fleet-tracking-location"
                        placeholder={
                          filters.category === 'customer'
                            ? 'All customer stations'
                            : filters.category === 'plant'
                              ? 'All plant locations'
                              : 'All other locations'
                        }
                        className="w-full bg-transparent outline-none placeholder:text-[var(--muted)]"
                      />
                    </Autocomplete.InputGroup>
                  </Autocomplete.Trigger>
                  {filters.locationName ? (
                    <button
                      type="button"
                      aria-label="Clear location filter"
                      onClick={(event) => {
                        event.stopPropagation();
                        updateFilters({ locationName: '' });
                      }}
                      className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]"
                    >
                      <X aria-hidden="true" size={15} />
                    </button>
                  ) : null}
                </div>
                <Autocomplete.Portal>
                  <Autocomplete.Positioner side="bottom" sideOffset={4}>
                    <Autocomplete.Popup className="z-50 max-h-56 w-[var(--anchor-width)] overflow-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--fg)] shadow-xl">
                      <Autocomplete.List>
                        {(location) => (
                          <Autocomplete.Item
                            key={location.name}
                            value={location}
                            className="cursor-pointer rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors hover:bg-[var(--surface)] focus:bg-[var(--surface)] data-[active]:bg-[var(--surface)]"
                          >
                            {location.name}
                          </Autocomplete.Item>
                        )}
                      </Autocomplete.List>
                      <Autocomplete.Empty className="px-3 py-2 text-sm font-normal text-[var(--muted)]">
                        No matching locations.
                      </Autocomplete.Empty>
                    </Autocomplete.Popup>
                  </Autocomplete.Positioner>
                </Autocomplete.Portal>
              </Autocomplete.Root>
              {selectedLocationOptions.length === 0 &&
              dashboard &&
              !summaryLoading ? (
                <span className="text-xs font-normal text-[var(--muted)]">
                  No known locations in this group.
                </span>
              ) : null}
            </div>
          ) : null}

          {hasFilters ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-9 rounded-lg px-3 text-sm font-semibold text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]"
              >
                Clear filters
              </button>
            </div>
          ) : null}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(20rem,0.8fr)]">
        <section
          aria-labelledby="tracking-assets-title"
          className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 id="tracking-assets-title" className="text-lg font-bold">
                  Fleet assets
                </h2>
                {isLoading ? (
                  <Spinner
                    label="Updating fleet assets"
                    className="size-4 text-[var(--brand)]"
                  />
                ) : null}
              </div>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {isLoading
                  ? 'Updating locations…'
                  : `${resultTotal} ${resultTotal === 1 ? 'asset' : 'assets'} match`}
              </p>
            </div>
            <p className="text-xs text-[var(--muted)]">
              {summaryLoading && !summary ? (
                <Skeleton className="h-4 w-24" />
              ) : (
                `${allCounts.total} total assets`
              )}
            </p>
          </div>

          {resultsError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm"
            >
              <span className="text-[var(--critical)]">{resultsError}</span>
              <button
                type="button"
                onClick={() => setRefreshVersion((version) => version + 1)}
                className="min-h-9 shrink-0 rounded-lg border border-[var(--border)] px-3 font-semibold"
              >
                Retry
              </button>
            </div>
          ) : isLoading && results === null ? (
            <div aria-busy="true" className="grid gap-2 sm:grid-cols-2">
              {Array.from({ length: RESULTS_PER_PAGE }).map((_, index) => (
                <div
                  key={index}
                  className="flex min-h-[92px] items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                >
                  <Skeleton className="size-9 shrink-0 rounded-xl" />
                  <div className="flex-1 space-y-3">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-4 w-40 max-w-full" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
              ))}
            </div>
          ) : results && results.length > 0 ? (
            <>
              <ul className="grid gap-2 sm:grid-cols-2">
                {visibleResults.map((result) => {
                  const AssetIcon =
                    result.assetType === 'truck' ? Truck : Package;

                  return (
                    <li
                      key={`${result.assetType}:${result.id}`}
                      className="motion-safe:animate-[item-enter_160ms_ease-out] min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 transition-colors duration-200"
                    >
                      <div className="flex items-start gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
                          <AssetIcon aria-hidden="true" size={17} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="break-all text-sm font-bold">
                              {result.assetNumber}
                            </h3>
                            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                              {result.assetType === 'truck' ? 'Truck' : 'Skid'}
                            </span>
                          </div>
                          <p className="mt-2 break-words text-sm font-medium">
                            {result.locationName}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--muted)]">
                            {categoryDescription(result.category)}
                          </p>
                          <LocationFreshness
                            source={result.locationSource}
                            updatedAt={result.locationUpdatedAt}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {resultPageCount > 1 ? (
                <nav
                  aria-label="Fleet asset result pages"
                  className="mt-4 flex items-center justify-between gap-3 text-sm"
                >
                  <button
                    type="button"
                    disabled={currentResultPage === 0}
                    onClick={() => setResultPage((page) => page - 1)}
                    className="min-h-9 rounded-lg border border-[var(--border)] px-3 font-semibold transition-all duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <span className="text-[var(--muted)]">
                    Page {currentResultPage + 1} of {resultPageCount}
                  </span>
                  <button
                    type="button"
                    disabled={currentResultPage + 1 >= resultPageCount}
                    onClick={() => setResultPage((page) => page + 1)}
                    className="min-h-9 rounded-lg border border-[var(--border)] px-3 font-semibold transition-all duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </nav>
              ) : null}
            </>
          ) : (
            <p className="rounded-xl bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
              No trucks or skids match these filters.
            </p>
          )}
        </section>

        <section
          aria-labelledby="tracking-map-title"
          className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 id="tracking-map-title" className="text-lg font-bold">
                Live map
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Fleet locations and active trips
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--brand)]">
              Coming soon
            </span>
          </div>

          <div className="grid min-h-64 place-items-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center sm:min-h-80">
            <div className="max-w-xs">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
                <MapPinned aria-hidden="true" size={25} />
              </span>
              <h3 className="mt-4 text-base font-bold">
                OpenStreetMap preview
              </h3>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                The map will connect to these filters and show live truck, skid,
                and active trip locations.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
