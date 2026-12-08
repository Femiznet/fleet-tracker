'use client';

import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { ChevronDown, Pencil, Search, Trash2, X } from 'lucide-react';
import {
  permanentlyDeleteSkidAction,
  searchSkidManagementItemsAction,
  updateSkidManagementItemAction,
  type SkidManagementItem,
} from '@/actions/skids';
import { announceFleetDataChanged } from '@/lib/events/fleet-data-events';
import { useSkidRegistrationDraftStore } from '@/stores/skid-registration-drafts';
import { useToastStore } from '@/stores/toasts';

export function SkidInventoryManager({
  locations,
  refreshVersion,
}: {
  locations: string[];
  refreshVersion: number;
}) {
  const [skids, setSkids] = useState<SkidManagementItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchRequestVersion, setSearchRequestVersion] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [totalCount, setTotalCount] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [deleteConfirmationId, setDeleteConfirmationId] = useState<
    string | null
  >(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [isLoading, startTransition] = useTransition();
  const hasHydrated = useSkidRegistrationDraftStore(
    (state) => state.hasHydrated,
  );
  const isOpen = useSkidRegistrationDraftStore((state) => state.isManagerOpen);
  const searchInput = useSkidRegistrationDraftStore(
    (state) => state.managerSearchInput,
  );
  const searchQuery = useSkidRegistrationDraftStore(
    (state) => state.managerSearchQuery,
  );
  const page = useSkidRegistrationDraftStore((state) => state.managerPage);
  const editingId = useSkidRegistrationDraftStore(
    (state) => state.editingSkidId,
  );
  const draft = useSkidRegistrationDraftStore((state) => state.editingDraft);
  const setManagerOpen = useSkidRegistrationDraftStore(
    (state) => state.setManagerOpen,
  );
  const setManagerSearchInput = useSkidRegistrationDraftStore(
    (state) => state.setManagerSearchInput,
  );
  const setManagerSearchQuery = useSkidRegistrationDraftStore(
    (state) => state.setManagerSearchQuery,
  );
  const setManagerPage = useSkidRegistrationDraftStore(
    (state) => state.setManagerPage,
  );
  const setManagerEditing = useSkidRegistrationDraftStore(
    (state) => state.setManagerEditing,
  );
  const updateManagerEditingDraft = useSkidRegistrationDraftStore(
    (state) => state.updateManagerEditingDraft,
  );
  const clearManagerEditing = useSkidRegistrationDraftStore(
    (state) => state.clearManagerEditing,
  );
  const showToast = useToastStore((state) => state.showToast);

  useEffect(() => {
    if (!hasHydrated || !isOpen || !searchQuery) return;

    let isCurrentRequest = true;
    startTransition(async () => {
      setLoadError(null);
      try {
        const result = await searchSkidManagementItemsAction({
          query: searchQuery,
          page,
        });
        if (!isCurrentRequest) return;
        if (!result.success) {
          setSkids([]);
          setTotalCount(0);
          setPageCount(0);
          setLoadError(result.error.error);
          return;
        }
        setSkids(result.data.items);
        setTotalCount(result.data.totalCount);
        setPageSize(result.data.pageSize);
        setPageCount(result.data.pageCount);
        if (result.data.page !== page) setManagerPage(result.data.page);
      } catch (error) {
        if (!isCurrentRequest) return;
        setSkids([]);
        setTotalCount(0);
        setPageCount(0);
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Failed to search the skid inventory.',
        );
      }
    });

    return () => {
      isCurrentRequest = false;
    };
  }, [
    isOpen,
    hasHydrated,
    page,
    refreshVersion,
    searchQuery,
    searchRequestVersion,
    setManagerPage,
    startTransition,
  ]);

  function toggleOpen() {
    setManagerOpen(!isOpen);
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setManagerSearchQuery(searchInput.trim());
    setManagerPage(1);
    clearManagerEditing();
    setDeleteConfirmationId(null);
    setRowError(null);
    setSearchRequestVersion((version) => version + 1);
  }

  function startEditing(skid: SkidManagementItem) {
    setManagerEditing(skid.id, {
      skidNum: skid.skidNum,
      slugNum: skid.slugNum ?? '',
      currentLoc: skid.currentLoc,
      isNew: skid.isNew,
    });
    setDeleteConfirmationId(null);
    setRowError(null);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId || !draft) return;

    const currentId = editingId;
    setPendingId(currentId);
    setRowError(null);
    try {
      const result = await updateSkidManagementItemAction({
        id: currentId,
        ...draft,
        skidNum: draft.skidNum.trim(),
        slugNum: draft.slugNum.trim() || null,
      });

      if (!result.success) {
        setRowError(result.error.error);
        return;
      }

      setSkids((current) =>
        current.map((skid) => (skid.id === currentId ? result.data : skid)),
      );
      clearManagerEditing();
      setRowError(null);
      setSearchRequestVersion((version) => version + 1);
      announceFleetDataChanged();
      showToast('success', `Skid ${result.data.skidNum} was updated.`);
    } catch (error) {
      setRowError(
        error instanceof Error ? error.message : 'Failed to update skid.',
      );
    } finally {
      setPendingId(null);
    }
  }

  async function handleDelete(id: string) {
    setPendingId(id);
    setRowError(null);
    try {
      const result = await permanentlyDeleteSkidAction(id);
      if (!result.success) {
        setRowError(result.error.error);
        return;
      }

      setSkids((current) => current.filter((skid) => skid.id !== id));
      setTotalCount((count) => Math.max(count - 1, 0));
      setDeleteConfirmationId(null);
      setRowError(null);
      setSearchRequestVersion((version) => version + 1);
      announceFleetDataChanged();
      showToast('success', 'Skid permanently deleted.');
    } catch (error) {
      setRowError(
        error instanceof Error ? error.message : 'Failed to delete skid.',
      );
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="skid-inventory-panel"
        onClick={toggleOpen}
        disabled={!hasHydrated}
        className="flex w-full items-center justify-between gap-3 rounded-xl text-left"
      >
        <span>
          <span className="block font-bold">Manage skids</span>
          <span className="block text-sm text-[var(--muted)]">
            Edit skid details or permanently remove a skid
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          size={18}
          className={`shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen ? (
        <div id="skid-inventory-panel" className="mt-5 space-y-4">
          <form
            onSubmit={handleSearch}
            className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <label className="relative block">
              <span className="sr-only">
                Search by skid number, slug, or location
              </span>
              <Search
                aria-hidden="true"
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="search"
                maxLength={100}
                value={searchInput}
                onChange={(event) => setManagerSearchInput(event.target.value)}
                disabled={!hasHydrated}
                placeholder="Search skid number, slug, or location"
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--input-bg)] pl-10 pr-3 text-sm text-[var(--fg)] placeholder:text-[var(--muted)]"
              />
            </label>
            <button
              type="submit"
              disabled={!hasHydrated || !searchInput.trim() || isLoading}
              className="min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Search
            </button>
          </form>

          {!searchQuery ? (
            <p className="rounded-xl bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
              Search by skid number, slug, or location to view matching skids.
              State and plant status remain managed in Plant Status.
            </p>
          ) : null}

          {loadError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() =>
                  setSearchRequestVersion((version) => version + 1)
                }
                className="min-h-9 rounded-lg border border-current px-3 font-semibold"
              >
                Retry
              </button>
            </div>
          ) : null}

          {isLoading ? (
            <p role="status" className="py-4 text-sm text-[var(--muted)]">
              Loading skids…
            </p>
          ) : null}

          {searchQuery && !isLoading && !loadError && totalCount === 0 ? (
            <p className="rounded-xl bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
              No skids match: {searchQuery}.
            </p>
          ) : null}

          {searchQuery &&
          !isLoading &&
          !loadError &&
          totalCount > 0 &&
          skids.length > 0 ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--muted)]">
                Showing {(page - 1) * pageSize + 1}–
                {Math.min(page * pageSize, totalCount)} of {totalCount} matching
                skids.
              </p>
              <ul aria-label="Skid search results" className="space-y-3">
                {skids.map((skid) => {
                  const isEditing = editingId === skid.id;
                  const isConfirmingDelete = deleteConfirmationId === skid.id;
                  const isPending = pendingId === skid.id;

                  return (
                    <li
                      key={skid.id}
                      className="rounded-2xl border border-[var(--border)] p-3 sm:p-4"
                    >
                      {isEditing && draft ? (
                        <form onSubmit={handleSave} className="space-y-4">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="grid gap-1.5 text-sm font-semibold">
                              Skid number
                              <input
                                required
                                maxLength={100}
                                value={draft.skidNum}
                                onChange={(event) =>
                                  updateManagerEditingDraft({
                                    skidNum: event.target.value,
                                  })
                                }
                                disabled={isPending}
                                className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)]"
                              />
                            </label>
                            <label className="grid gap-1.5 text-sm font-semibold">
                              Secondary / slug number
                              <input
                                inputMode="numeric"
                                pattern="[0-9]{4}"
                                maxLength={4}
                                title="Enter exactly 4 digits"
                                value={draft.slugNum}
                                onChange={(event) =>
                                  updateManagerEditingDraft({
                                    slugNum: event.target.value
                                      .replace(/[^0-9]/g, '')
                                      .slice(0, 4),
                                  })
                                }
                                disabled={isPending}
                                className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)]"
                                placeholder="Optional"
                              />
                            </label>
                            <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">
                              Current location
                              <select
                                required
                                value={draft.currentLoc}
                                onChange={(event) =>
                                  updateManagerEditingDraft({
                                    currentLoc: event.target.value,
                                  })
                                }
                                disabled={isPending}
                                className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)]"
                              >
                                {!locations.includes(draft.currentLoc) ? (
                                  <option value={draft.currentLoc}>
                                    {draft.currentLoc}
                                  </option>
                                ) : null}
                                {locations.map((location) => (
                                  <option key={location} value={location}>
                                    {location}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>

                          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                            <input
                              type="checkbox"
                              checked={draft.isNew}
                              onChange={(event) =>
                                updateManagerEditingDraft({
                                  isNew: event.target.checked,
                                })
                              }
                              disabled={isPending}
                              className="size-4 accent-[var(--brand)]"
                            />
                            <span className="text-sm font-semibold">
                              Mark as new
                            </span>
                          </label>

                          {rowError ? (
                            <p
                              role="alert"
                              className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
                            >
                              {rowError}
                            </p>
                          ) : null}

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="submit"
                              disabled={isPending}
                              className="min-h-10 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:opacity-50"
                            >
                              {isPending ? 'Saving…' : 'Save changes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                clearManagerEditing();
                                setRowError(null);
                              }}
                              disabled={isPending}
                              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                            >
                              <X aria-hidden="true" size={16} />
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="break-all font-bold text-[var(--fg)]">
                              {skid.skidNum}
                            </p>
                            <p className="mt-1 break-words text-sm text-[var(--muted)]">
                              {skid.currentLoc}
                              {skid.slugNum ? ` · Slug ${skid.slugNum}` : ''}
                            </p>
                            {skid.isNew ? (
                              <span className="mt-2 inline-flex rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--brand)]">
                                New
                              </span>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 flex-wrap gap-2">
                            <button
                              type="button"
                              aria-label={`Edit skid ${skid.skidNum}`}
                              onClick={() => startEditing(skid)}
                              disabled={pendingId !== null}
                              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold hover:bg-[var(--surface)] disabled:opacity-50"
                            >
                              <Pencil aria-hidden="true" size={15} />
                              Edit
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete skid ${skid.skidNum}`}
                              onClick={() => {
                                setDeleteConfirmationId(skid.id);
                                clearManagerEditing();
                                setRowError(null);
                              }}
                              disabled={pendingId !== null}
                              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--critical)]/40 px-3 text-sm font-semibold text-[var(--critical)] hover:bg-[var(--critical)]/5 disabled:opacity-50"
                            >
                              <Trash2 aria-hidden="true" size={15} />
                              Delete
                            </button>
                          </div>
                        </div>
                      )}

                      {isConfirmingDelete ? (
                        <div className="mt-3 rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3">
                          <p className="text-sm font-semibold text-[var(--critical)]">
                            Permanently delete {skid.skidNum}? This cannot be
                            undone. Skids with movement history cannot be
                            deleted.
                          </p>
                          {rowError ? (
                            <p
                              role="alert"
                              className="mt-2 text-sm text-[var(--critical)]"
                            >
                              {rowError}
                            </p>
                          ) : null}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDelete(skid.id)}
                              disabled={isPending}
                              className="min-h-10 rounded-lg bg-[var(--critical)] px-4 text-sm font-bold text-white disabled:opacity-50"
                            >
                              {isPending ? 'Deleting…' : 'Delete permanently'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteConfirmationId(null);
                                setRowError(null);
                              }}
                              disabled={isPending}
                              className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {pageCount > 1 ? (
                <nav
                  aria-label="Skid search result pages"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <p className="text-sm text-[var(--muted)]">
                    Page {page} of {pageCount}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        clearManagerEditing();
                        setManagerPage(page - 1);
                      }}
                      disabled={page <= 1 || isLoading}
                      className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearManagerEditing();
                        setManagerPage(page + 1);
                      }}
                      disabled={page >= pageCount || isLoading}
                      className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                </nav>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
