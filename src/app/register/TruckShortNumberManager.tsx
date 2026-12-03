'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import {
  listTruckShortNumbersAction,
  updateTruckShortNumberAction,
  type TruckShortNumberOption,
} from '@/actions/trucks';
import { useToastStore } from '@/stores/toasts';

const TRUCKS_PER_PAGE = 10;

export function TruckShortNumberManager() {
  const [isOpen, setIsOpen] = useState(false);
  const [trucks, setTrucks] = useState<TruckShortNumberOption[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showToast = useToastStore((state) => state.showToast);

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    void listTruckShortNumbersAction()
      .then((result) => {
        if (!active) return;
        if (!result.success) {
          setError(result.error.error);
          return;
        }
        setTrucks(result.data);
        setDrafts({});
        setPage(1);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(
          caught instanceof Error
            ? caught.message
            : 'Failed to load truck short numbers.',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  function toggleOpen() {
    if (!isOpen) {
      setIsLoading(true);
      setError(null);
    }
    setIsOpen(!isOpen);
  }

  async function saveShortNumber(truck: TruckShortNumberOption) {
    const slugNum = (drafts[truck.id] ?? truck.slugNum ?? '').trim();
    if (slugNum === (truck.slugNum ?? '')) return;

    setPendingId(truck.id);
    setError(null);
    try {
      const result = await updateTruckShortNumberAction({
        id: truck.id,
        slugNum,
      });
      if (!result.success) {
        setError(result.error.error);
        return;
      }

      setTrucks((current) =>
        current.map((item) => (item.id === truck.id ? result.data : item)),
      );
      setDrafts((current) => {
        const next = { ...current };
        delete next[truck.id];
        return next;
      });
      showToast('success', `Short number saved for ${truck.truckNum}.`);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Failed to update truck short number.',
      );
    } finally {
      setPendingId(null);
    }
  }

  const normalizedSearch = search.trim().toLowerCase();
  const visibleTrucks = trucks.filter(
    (truck) =>
      !normalizedSearch ||
      truck.truckNum.toLowerCase().includes(normalizedSearch) ||
      (truck.slugNum ?? '').toLowerCase().includes(normalizedSearch),
  );
  const pageCount = Math.ceil(visibleTrucks.length / TRUCKS_PER_PAGE);
  const currentPage = Math.min(page, Math.max(pageCount, 1));
  const paginatedTrucks = visibleTrucks.slice(
    (currentPage - 1) * TRUCKS_PER_PAGE,
    currentPage * TRUCKS_PER_PAGE,
  );

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="truck-short-number-panel"
        onClick={toggleOpen}
        className="flex w-full items-center justify-between gap-3 rounded-xl text-left"
      >
        <span>
          <span role="heading" aria-level={2} className="block font-bold">
            Edit truck short numbers
          </span>
          <span className="block text-sm text-[var(--muted)]">
            Assign a short string to any seeded truck
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          size={18}
          className={`shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen ? (
        <div id="truck-short-number-panel" className="mt-4 space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Short numbers are stored as text, so leading zeroes are preserved.
          </p>
          <label className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] px-3 focus-within:ring-2 focus-within:ring-[var(--ring)]">
            <Search
              aria-hidden="true"
              size={17}
              className="shrink-0 text-[var(--muted)]"
            />
            <span className="sr-only">Search trucks</span>
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search truck number or short number"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
            />
          </label>

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
            >
              {error}
            </p>
          ) : null}
          {isLoading ? (
            <p role="status" className="text-sm text-[var(--muted)]">
              Loading trucks…
            </p>
          ) : trucks.length === 0 && !error ? (
            <p className="text-sm text-[var(--muted)]">
              No trucks are registered yet.
            </p>
          ) : visibleTrucks.length === 0 && !error ? (
            <p className="text-sm text-[var(--muted)]">
              No trucks match your search.
            </p>
          ) : (
            <div className="space-y-3">
              {pageCount > 1 ? (
                <p className="text-xs text-[var(--muted)]">
                  Showing {(currentPage - 1) * TRUCKS_PER_PAGE + 1}–
                  {Math.min(
                    currentPage * TRUCKS_PER_PAGE,
                    visibleTrucks.length,
                  )}{' '}
                  of {visibleTrucks.length} matching trucks.
                </p>
              ) : null}
              <ul className="grid gap-2">
                {paginatedTrucks.map((truck) => {
                  const value = drafts[truck.id] ?? truck.slugNum ?? '';
                  const isChanged = value.trim() !== (truck.slugNum ?? '');

                  return (
                    <li
                      key={truck.id}
                      className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 sm:flex-row sm:items-end sm:justify-between sm:px-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="mb-1 text-sm font-bold">
                          {truck.truckNum}
                        </p>
                        <label
                          htmlFor={`truck-short-number-${truck.id}`}
                          className="grid gap-1 text-xs font-semibold text-[var(--muted)]"
                        >
                          Short number
                          <input
                            id={`truck-short-number-${truck.id}`}
                            type="text"
                            maxLength={100}
                            autoComplete="off"
                            value={value}
                            onChange={(event) =>
                              setDrafts((current) => ({
                                ...current,
                                [truck.id]: event.target.value,
                              }))
                            }
                            disabled={pendingId === truck.id}
                            className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)]"
                            placeholder="Optional"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() => void saveShortNumber(truck)}
                        disabled={!isChanged || pendingId !== null}
                        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                      >
                        {pendingId === truck.id ? 'Saving…' : 'Save'}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {pageCount > 1 ? (
                <nav
                  aria-label="Truck short number pages"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <p className="text-sm text-[var(--muted)]">
                    Page {currentPage} of {pageCount}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPage(currentPage - 1)}
                      disabled={currentPage <= 1 || isLoading}
                      className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage(currentPage + 1)}
                      disabled={currentPage >= pageCount || isLoading}
                      className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                </nav>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
