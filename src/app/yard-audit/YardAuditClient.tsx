'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Search,
  Truck,
  Undo2,
  X,
} from 'lucide-react';
import {
  getYardAuditSummaryAction,
  listYardAuditSkidsAction,
  resetYardAuditLocationsAction,
  updateYardAuditLocationAction,
  type YardAuditSkid,
  type YardAuditSummary,
} from '@/actions/skids';
import { useToastStore } from '@/stores/toasts';
import { Skeleton } from '@/components/ui/skeleton';
import { PendingButton } from '@/components/ui/pending-button';

type ResetMode = 'normal' | 'force';

const STATUS_LABELS: Record<YardAuditSkid['status'], string> = {
  available: 'Available',
  in_transit: 'In transit',
  at_customer: 'At customer',
  maintenance: 'Maintenance',
};
const STATUS_TAG_CLASSES: Record<YardAuditSkid['status'], string> = {
  available:
    'border-emerald-700/40 bg-emerald-100 text-emerald-950 dark:border-emerald-300/40 dark:bg-emerald-950/60 dark:text-emerald-100',
  in_transit:
    'border-sky-700/40 bg-sky-100 text-sky-950 dark:border-sky-300/40 dark:bg-sky-950/60 dark:text-sky-100',
  at_customer:
    'border-amber-700/40 bg-amber-100 text-amber-950 dark:border-amber-300/40 dark:bg-amber-950/60 dark:text-amber-100',
  maintenance:
    'border-rose-700/40 bg-rose-100 text-rose-950 dark:border-rose-300/40 dark:bg-rose-950/60 dark:text-rose-100',
};
const AUDIT_PAGE_SIZE = 5;
const CONFIRMED_ROW_VISIBLE_MS = 30_000;
const SEARCH_DEBOUNCE_MS = 300;

function isConfirmedInPlant(skid: YardAuditSkid) {
  return (
    !skid.isInTransit &&
    skid.locationVerificationStatus === 'in_plant' &&
    skid.currentLoc.trim().toUpperCase() === 'GASTECH PLANT'
  );
}

function matchesSkidSearch(skid: YardAuditSkid, query: string) {
  return [skid.skidNum, skid.status, skid.currentLoc].some((value) =>
    value.toLowerCase().includes(query),
  );
}

export default function YardAuditClient() {
  const [pendingSkids, setPendingSkids] = useState<YardAuditSkid[]>([]);
  const [confirmedSkids, setConfirmedSkids] = useState<YardAuditSkid[]>([]);
  const [inTransitSkids, setInTransitSkids] = useState<YardAuditSkid[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [confirmedTotal, setConfirmedTotal] = useState(0);
  const [inTransitTotal, setInTransitTotal] = useState(0);
  const [pendingPageCount, setPendingPageCount] = useState(1);
  const [confirmedPageCount, setConfirmedPageCount] = useState(1);
  const [inTransitPageCount, setInTransitPageCount] = useState(1);
  const [summary, setSummary] = useState<YardAuditSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState('');
  const [sectionLoading, setSectionLoading] = useState({
    pending: true,
    confirmed: true,
    inTransit: true,
  });
  const [sectionErrors, setSectionErrors] = useState({
    pending: '',
    confirmed: '',
    inTransit: '',
  });
  const [query, setQuery] = useState('');
  const [pendingPage, setPendingPage] = useState(1);
  const [confirmedPage, setConfirmedPage] = useState(1);
  const [inTransitPage, setInTransitPage] = useState(1);
  const [resetMode, setResetMode] = useState<ResetMode | null>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingSkidIds, setPendingSkidIds] = useState<Set<string>>(
    () => new Set(),
  );
  const pendingSkidIdsRef = useRef(new Set<string>());
  const [autoHiddenConfirmedSkidIds, setAutoHiddenConfirmedSkidIds] = useState(
    () => new Set<string>(),
  );
  const confirmedRowTimersRef = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );
  const showToast = useToastStore((state) => state.showToast);
  const loadSummary = useCallback(async () => {
    setIsLoadingSummary(true);
    setSummaryError('');
    const result = await getYardAuditSummaryAction();
    if (result.success) {
      setSummary(result.data);
    } else {
      setSummaryError(result.error.error);
    }
    setIsLoadingSummary(false);
  }, []);

  const autoHiddenConfirmedSkidIdsRef = useRef(autoHiddenConfirmedSkidIds);
  useEffect(() => {
    autoHiddenConfirmedSkidIdsRef.current = autoHiddenConfirmedSkidIds;
  }, [autoHiddenConfirmedSkidIds]);

  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const debouncedQueryRef = useRef(debouncedQuery);
  useEffect(() => {
    debouncedQueryRef.current = debouncedQuery;
  }, [debouncedQuery]);

  const loadSection = useCallback(
    async (
      section: 'pending' | 'confirmed' | 'in_transit',
      page: number,
      searchQuery?: string,
    ) => {
      const activeQuery = searchQuery ?? debouncedQueryRef.current;
      const key = section === 'in_transit' ? 'inTransit' : section;
      setSectionLoading((current) => ({ ...current, [key]: true }));
      setSectionErrors((current) => ({ ...current, [key]: '' }));
      const result = await listYardAuditSkidsAction({
        section,
        query: activeQuery,
        page,
        pageSize: AUDIT_PAGE_SIZE,
      });
      if (result.success) {
        if (section === 'pending') {
          setPendingSkids(result.data.skids);
          setPendingTotal(result.data.total);
          setPendingPageCount(result.data.pageCount);
        } else if (section === 'confirmed') {
          setConfirmedSkids(
            result.data.skids.filter(
              (skid) => !autoHiddenConfirmedSkidIdsRef.current.has(skid.id),
            ),
          );
          setConfirmedTotal(result.data.total);
          setConfirmedPageCount(result.data.pageCount);
        } else {
          setInTransitSkids(result.data.skids);
          setInTransitTotal(result.data.total);
          setInTransitPageCount(result.data.pageCount);
        }
      } else {
        setSectionErrors((current) => ({
          ...current,
          [key]: result.error.error,
        }));
      }
      setSectionLoading((current) => ({ ...current, [key]: false }));
    },
    [],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setPendingPage(1);
      setConfirmedPage(1);
      setInTransitPage(1);
      setDebouncedQuery(query);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query]);

  const normalizedQuery = query.trim().toLowerCase();
  const debouncedNormalizedQuery = debouncedQuery.trim().toLowerCase();
  const activeConfirmedSkids = confirmedSkids.filter(
    (skid) => !autoHiddenConfirmedSkidIds.has(skid.id),
  );
  const shouldLoadDatabase =
    debouncedNormalizedQuery === normalizedQuery &&
    (!normalizedQuery ||
      ![...pendingSkids, ...activeConfirmedSkids, ...inTransitSkids].some(
        (skid) => matchesSkidSearch(skid, normalizedQuery),
      ));

  useEffect(() => {
    if (!shouldLoadDatabase) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSection('pending', pendingPage, debouncedQuery);
  }, [debouncedQuery, loadSection, pendingPage, shouldLoadDatabase]);

  useEffect(() => {
    if (!shouldLoadDatabase) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSection('confirmed', confirmedPage, debouncedQuery);
  }, [confirmedPage, debouncedQuery, loadSection, shouldLoadDatabase]);

  useEffect(() => {
    if (!shouldLoadDatabase) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSection('in_transit', inTransitPage, debouncedQuery);
  }, [debouncedQuery, inTransitPage, loadSection, shouldLoadDatabase]);

  useEffect(
    () => () => {
      confirmedRowTimersRef.current.forEach(clearTimeout);
      confirmedRowTimersRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    const skids = [...pendingSkids, ...confirmedSkids, ...inTransitSkids];
    skids.forEach((skid) => {
      if (
        !isConfirmedInPlant(skid) ||
        autoHiddenConfirmedSkidIds.has(skid.id) ||
        confirmedRowTimersRef.current.has(skid.id)
      ) {
        return;
      }

      const timer = setTimeout(() => {
        confirmedRowTimersRef.current.delete(skid.id);
        setAutoHiddenConfirmedSkidIds((current) =>
          new Set(current).add(skid.id),
        );
      }, CONFIRMED_ROW_VISIBLE_MS);
      confirmedRowTimersRef.current.set(skid.id, timer);
    });
  }, [
    autoHiddenConfirmedSkidIds,
    confirmedSkids,
    inTransitSkids,
    pendingSkids,
  ]);

  const groups = {
    confirmed: activeConfirmedSkids,
    pending: pendingSkids,
    inTransit: inTransitSkids,
  };
  const hasActiveListMatch =
    normalizedQuery !== '' &&
    [...groups.pending, ...groups.confirmed, ...groups.inTransit].some((skid) =>
      matchesSkidSearch(skid, normalizedQuery),
    );
  const pendingPageSkids =
    normalizedQuery && !hasActiveListMatch
      ? []
      : groups.pending.filter((skid) =>
          matchesSkidSearch(skid, normalizedQuery),
        );
  const confirmedPageSkids =
    normalizedQuery && !hasActiveListMatch
      ? []
      : groups.confirmed.filter((skid) =>
          matchesSkidSearch(skid, normalizedQuery),
        );
  const inTransitPageSkids =
    normalizedQuery && !hasActiveListMatch
      ? []
      : groups.inTransit.filter((skid) =>
          matchesSkidSearch(skid, normalizedQuery),
        );
  const displayPendingTotal = normalizedQuery
    ? pendingPageSkids.length
    : pendingTotal;
  const displayConfirmedTotal = normalizedQuery
    ? confirmedPageSkids.length
    : confirmedTotal;
  const displayInTransitTotal = normalizedQuery
    ? inTransitPageSkids.length
    : inTransitTotal;
  const displayPendingPageCount = normalizedQuery ? 1 : pendingPageCount;
  const displayConfirmedPageCount = normalizedQuery ? 1 : confirmedPageCount;
  const displayInTransitPageCount = normalizedQuery ? 1 : inTransitPageCount;
  const currentPendingPage = Math.min(pendingPage, displayPendingPageCount);
  const currentConfirmedPage = Math.min(
    confirmedPage,
    displayConfirmedPageCount,
  );
  const currentInTransitPage = Math.min(
    inTransitPage,
    displayInTransitPageCount,
  );
  const isDebouncingSearch =
    normalizedQuery !== '' &&
    !hasActiveListMatch &&
    debouncedNormalizedQuery !== normalizedQuery;

  const allNonTransit = summary?.allNonTransit ?? 0;
  const confirmedCount = summary?.confirmed ?? 0;
  const progress =
    allNonTransit === 0
      ? 0
      : Math.round((confirmedCount / allNonTransit) * 100);

  function clearConfirmedRowTimer(skidId: string) {
    const timer = confirmedRowTimersRef.current.get(skidId);
    if (timer !== undefined) clearTimeout(timer);
    confirmedRowTimersRef.current.delete(skidId);
  }

  function clearConfirmedRowTimers() {
    confirmedRowTimersRef.current.forEach(clearTimeout);
    confirmedRowTimersRef.current.clear();
  }

  function applyReset() {
    if (!resetMode) return;
    const mode = resetMode;
    setResetMode(null);

    startTransition(async () => {
      try {
        const result = await resetYardAuditLocationsAction({
          force: mode === 'force',
        });

        if (!result.success) {
          showToast('error', result.error.error);
          return;
        }

        clearConfirmedRowTimers();
        setAutoHiddenConfirmedSkidIds(new Set());
        setPendingPage(1);
        setConfirmedPage(1);
        setInTransitPage(1);
        await Promise.all([
          loadSummary(),
          loadSection('pending', 1),
          loadSection('confirmed', 1),
          loadSection('in_transit', 1),
        ]);
        showToast(
          'success',
          mode === 'force'
            ? 'All skid locations reset; active transit locations were preserved.'
            : 'Non-transit skid locations reset to Pending.',
        );
      } catch (error) {
        showToast(
          'error',
          error instanceof Error ? error.message : 'Failed to reset locations.',
        );
      }
    });
  }

  async function updateSkidLocation(
    skid: YardAuditSkid,
    location: 'pending' | 'in_plant',
  ) {
    if (isPending || pendingSkidIdsRef.current.has(skid.id)) return;

    const nextPendingIds = new Set(pendingSkidIdsRef.current).add(skid.id);
    pendingSkidIdsRef.current = nextPendingIds;
    setPendingSkidIds(nextPendingIds);

    try {
      const result = await updateYardAuditLocationAction({
        id: skid.id,
        location,
      });

      if (!result.success) {
        showToast('error', result.error.error);
        return;
      }

      await Promise.all([
        loadSummary(),
        loadSection('pending', pendingPage),
        loadSection('confirmed', confirmedPage),
        loadSection('in_transit', inTransitPage),
      ]);
      clearConfirmedRowTimer(skid.id);
      setAutoHiddenConfirmedSkidIds((current) => {
        if (!current.has(skid.id)) return current;
        const next = new Set(current);
        next.delete(skid.id);
        return next;
      });
      showToast(
        'success',
        location === 'in_plant'
          ? `${skid.skidNum} confirmed in plant.`
          : `${skid.skidNum} returned to Pending.`,
      );
    } catch (error) {
      showToast(
        'error',
        error instanceof Error
          ? error.message
          : 'Failed to update skid location.',
      );
    } finally {
      const nextPendingIds = new Set(pendingSkidIdsRef.current);
      nextPendingIds.delete(skid.id);
      pendingSkidIdsRef.current = nextPendingIds;
      setPendingSkidIds(nextPendingIds);
    }
  }

  return (
    <div className="space-y-4 pb-4">
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1">
            {isLoadingSummary ? (
              <div className="space-y-2">
                <Skeleton className="h-5 w-64 max-w-full" />
                <Skeleton className="h-2.5 w-full rounded-full" />
              </div>
            ) : summaryError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--critical)]/40 px-3 py-3"
              >
                <p className="text-sm text-[var(--muted)]">{summaryError}</p>
                <button
                  type="button"
                  onClick={loadSummary}
                  className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                >
                  <RefreshCw aria-hidden="true" size={15} />
                  Retry
                </button>
              </div>
            ) : allNonTransit > 0 && confirmedCount === allNonTransit ? (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2
                  aria-hidden="true"
                  size={18}
                  className="mt-0.5 shrink-0"
                />
                All non-transit skids are confirmed in the plant.
              </div>
            ) : null}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-bold">
                {confirmedCount} of {allNonTransit} non-transit skids confirmed
                in plant
              </p>
              <p className="text-xs font-semibold text-[var(--muted)]">
                {summary?.pending ?? 0} pending · {summary?.inTransit ?? 0} in
                transit
              </p>
            </div>
            <div
              className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--surface)]"
              role="progressbar"
              aria-label="Skids confirmed in plant"
              aria-valuemin={0}
              aria-valuemax={allNonTransit}
              aria-valuenow={confirmedCount}
            >
              <div
                className="h-full rounded-full bg-emerald-600 transition-[width] duration-500 motion-reduce:transition-none"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:w-auto lg:flex">
            <button
              type="button"
              onClick={() => setResetMode('normal')}
              disabled={
                isPending || pendingSkidIds.size > 0 || allNonTransit === 0
              }
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-bold hover:bg-[var(--surface)] disabled:opacity-50"
            >
              <RefreshCw aria-hidden="true" size={16} />
              Reset non-transit
            </button>
            <button
              type="button"
              onClick={() => setResetMode('force')}
              disabled={
                isPending ||
                pendingSkidIds.size > 0 ||
                (summary?.allNonTransit ?? 0) + (summary?.inTransit ?? 0) === 0
              }
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-amber-900 bg-amber-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-100"
            >
              <AlertTriangle aria-hidden="true" size={16} />
              Force reset
            </button>
          </div>
        </div>

        <label className="mt-4 flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] px-3 focus-within:ring-2 focus-within:ring-[var(--ring)]">
          <Search
            aria-hidden="true"
            size={17}
            className="shrink-0 text-[var(--muted)]"
          />
          <span className="sr-only">Search by skid number or status</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by skid ID or status"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
              }}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)]"
            >
              <X aria-hidden="true" size={16} />
            </button>
          ) : null}
        </label>
      </section>

      {!isLoadingSummary &&
      summary &&
      summary.allNonTransit + summary.inTransit === 0 ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-center text-sm text-[var(--muted)] shadow-sm">
          No skids are registered yet.
        </section>
      ) : (
        <>
          <SkidSection
            title="Pending verification"
            count={displayPendingTotal}
            description="Confirm each skid only after you physically see it in the plant."
            emptyMessage="No pending skids match your search."
            isLoading={sectionLoading.pending || isDebouncingSearch}
            error={sectionErrors.pending}
            onRetry={() => loadSection('pending', currentPendingPage)}
            footer={
              displayPendingTotal > AUDIT_PAGE_SIZE ? (
                <SkidPagination
                  label="Pending verification pages"
                  page={currentPendingPage}
                  pageCount={pendingPageCount}
                  totalCount={displayPendingTotal}
                  onPageChange={setPendingPage}
                />
              ) : null
            }
          >
            {pendingPageSkids.map((skid) => (
              <SkidRow
                key={skid.id}
                skid={skid}
                isPending={pendingSkidIds.has(skid.id)}
              >
                <button
                  type="button"
                  onClick={() => updateSkidLocation(skid, 'in_plant')}
                  disabled={isPending || pendingSkidIds.has(skid.id)}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-3 py-2 text-sm font-bold text-[var(--brand-foreground)] shadow-sm hover:brightness-105 disabled:opacity-50 sm:w-auto sm:px-4"
                >
                  {pendingSkidIds.has(skid.id) ? (
                    <LoaderCircle
                      aria-hidden="true"
                      size={16}
                      className="animate-spin"
                    />
                  ) : (
                    <Check aria-hidden="true" size={16} />
                  )}
                  Confirm in plant
                </button>
              </SkidRow>
            ))}
          </SkidSection>

          <SkidSection
            title="Confirmed in plant"
            count={displayConfirmedTotal}
            description="These locations were confirmed during this audit."
            emptyMessage="No confirmed skids match your search."
            isLoading={sectionLoading.confirmed || isDebouncingSearch}
            error={sectionErrors.confirmed}
            onRetry={() => loadSection('confirmed', currentConfirmedPage)}
            footer={
              displayConfirmedTotal > AUDIT_PAGE_SIZE ? (
                <SkidPagination
                  label="Confirmed in plant pages"
                  page={currentConfirmedPage}
                  pageCount={confirmedPageCount}
                  totalCount={displayConfirmedTotal}
                  onPageChange={setConfirmedPage}
                />
              ) : null
            }
          >
            {confirmedPageSkids.map((skid) => (
              <SkidRow
                key={skid.id}
                skid={skid}
                isPending={pendingSkidIds.has(skid.id)}
              >
                <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
                  <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-emerald-700/40 bg-emerald-100 px-3 text-sm font-bold text-emerald-950 dark:border-emerald-300/40 dark:bg-emerald-950/60 dark:text-emerald-100">
                    <MapPin aria-hidden="true" size={15} />
                    In plant
                  </span>
                  <button
                    type="button"
                    onClick={() => updateSkidLocation(skid, 'pending')}
                    disabled={isPending || pendingSkidIds.has(skid.id)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)] disabled:opacity-50"
                  >
                    <Undo2 aria-hidden="true" size={15} />
                    Undo
                  </button>
                </div>
              </SkidRow>
            ))}
          </SkidSection>

          <SkidSection
            title="In transit"
            count={displayInTransitTotal}
            description="Active trips are protected from the normal reset and cannot be yard-confirmed."
            emptyMessage="No in-transit skids match your search."
            isLoading={sectionLoading.inTransit || isDebouncingSearch}
            error={sectionErrors.inTransit}
            onRetry={() => loadSection('in_transit', currentInTransitPage)}
            footer={
              displayInTransitTotal > AUDIT_PAGE_SIZE ? (
                <SkidPagination
                  label="In-transit skid pages"
                  page={currentInTransitPage}
                  pageCount={inTransitPageCount}
                  totalCount={displayInTransitTotal}
                  onPageChange={setInTransitPage}
                />
              ) : null
            }
          >
            {inTransitPageSkids.map((skid) => (
              <SkidRow key={skid.id} skid={skid}>
                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-sky-700/40 bg-sky-100 px-3 text-sm font-bold text-sky-950 dark:border-sky-300/40 dark:bg-sky-950/60 dark:text-sky-100">
                  <Truck aria-hidden="true" size={15} />
                  Movement tracked
                </span>
              </SkidRow>
            ))}
          </SkidSection>
        </>
      )}

      {resetMode ? (
        <ResetConfirmation
          mode={resetMode}
          isPending={isPending}
          onCancel={() => setResetMode(null)}
          onConfirm={applyReset}
        />
      ) : null}
    </div>
  );
}

function SkidPagination({
  label,
  page,
  pageCount,
  totalCount,
  onPageChange,
}: {
  label: string;
  page: number;
  pageCount: number;
  totalCount: number;
  onPageChange: (page: number) => void;
}) {
  if (pageCount <= 1) return null;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p aria-live="polite" className="text-xs font-medium text-[var(--muted)]">
        Showing {(page - 1) * AUDIT_PAGE_SIZE + 1}–
        {Math.min(page * AUDIT_PAGE_SIZE, totalCount)} of {totalCount}
      </p>
      <nav
        aria-label={label}
        className="flex items-center justify-between gap-2 sm:justify-end"
      >
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold transition-all duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <span
          aria-current="page"
          className="min-w-20 text-center text-xs font-semibold text-[var(--muted)]"
        >
          Page {page} of {pageCount}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page === pageCount}
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold transition-all duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Next
        </button>
      </nav>
    </div>
  );
}

function SkidSection({
  title,
  count,
  description,
  emptyMessage,
  footer,
  isLoading,
  error,
  onRetry,
  children,
}: {
  title: string;
  count: number;
  description: string;
  emptyMessage: string;
  footer?: React.ReactNode;
  isLoading: boolean;
  error: string;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
      <header className="mb-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          <span className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-sm font-bold text-[var(--fg)]">
            {count}
          </span>
        </div>
        <p className="mt-1 text-sm text-[var(--muted)]">{description}</p>
      </header>
      <div className="grid gap-2">
        {isLoading ? (
          <>
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="flex min-h-[72px] items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 sm:px-4"
              >
                <div className="space-y-2">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
                <Skeleton className="h-11 w-28" />
              </div>
            ))}
          </>
        ) : error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--critical)]/40 bg-[var(--bg)] px-3 py-4"
          >
            <p className="text-sm text-[var(--muted)]">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
            >
              <RefreshCw aria-hidden="true" size={15} />
              Retry
            </button>
          </div>
        ) : count > 0 ? (
          children
        ) : (
          <p className="rounded-xl border border-dashed border-[var(--border)] px-3 py-4 text-sm text-[var(--muted)]">
            {emptyMessage}
          </p>
        )}
      </div>
      {footer ? (
        <div className="mt-3 border-t border-[var(--border)] pt-3">
          {footer}
        </div>
      ) : null}
    </section>
  );
}

function SkidRow({
  skid,
  children,
  isPending = false,
}: {
  skid: YardAuditSkid;
  children: React.ReactNode;
  isPending?: boolean;
}) {
  return (
    <article
      className={`motion-safe:animate-[item-enter_160ms_ease-out] flex flex-col gap-3 rounded-xl border bg-[var(--bg)] p-3 transition-all duration-200 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4 ${
        isPending
          ? 'border-[var(--brand)]/60 opacity-70'
          : 'border-[var(--border)]'
      }`}
    >
      <div className="min-w-0">
        <h3 className="break-all text-base font-bold">{skid.skidNum}</h3>
        <p className="mt-1">
          <span
            className={`inline-flex min-h-7 items-center rounded-full border px-2.5 py-1 text-xs font-bold ${STATUS_TAG_CLASSES[skid.status]}`}
          >
            <span className="sr-only">Operational status: </span>
            {STATUS_LABELS[skid.status]}
          </span>
        </p>
      </div>
      <div className="flex w-full shrink-0 sm:w-auto">{children}</div>
    </article>
  );
}

function ResetConfirmation({
  mode,
  isPending,
  onCancel,
  onConfirm,
}: {
  mode: ResetMode;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const isForce = mode === 'force';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPending) onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !isPending) onCancel();
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="yard-reset-title"
        aria-describedby="yard-reset-description"
        className="motion-safe:animate-[dialog-enter_180ms_ease-out] w-full max-w-lg origin-bottom rounded-t-3xl border border-[var(--border)] bg-[var(--card)] p-5 text-[var(--fg)] shadow-2xl sm:origin-center sm:rounded-2xl"
      >
        <h2 id="yard-reset-title" className="text-lg font-bold">
          {isForce
            ? 'Force reset all skid verification?'
            : 'Start a new yard audit?'}
        </h2>
        <p
          id="yard-reset-description"
          className="mt-2 text-sm leading-6 text-[var(--muted)]"
        >
          {isForce
            ? 'Every skid will need verification again. Active in-transit locations and movement records will remain intact; in-transit skids will stay in their own section.'
            : 'All non-transit skids—including skids last recorded at a customer—will become Pending. Skids with an active in-transit trip are left unchanged. No movement history or operational status will be changed.'}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-bold disabled:opacity-50"
          >
            Cancel
          </button>
          <PendingButton
            pending={isPending}
            pendingLabel="Resetting..."
            idleLabel={isForce ? 'Force reset' : 'Confirm reset'}
            type="button"
            onClick={onConfirm}
            className={`min-h-11 rounded-xl px-4 text-sm font-bold text-white ${
              isForce
                ? 'bg-amber-700 hover:bg-amber-800'
                : 'bg-[var(--brand)] text-[var(--brand-foreground)]'
            }`}
          />
        </div>
      </section>
    </div>
  );
}
