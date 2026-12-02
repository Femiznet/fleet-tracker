'use client';

import { useOptimistic, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { SearchableSelect } from '@/components/SearchableSelect';

type MessageReviewStatus =
  | 'all'
  | 'needs_review'
  | 'pending_edit'
  | 'dispatched'
  | 'rejected'
  | 'failed';

type MessageReviewTimeRange = 'all' | '24h' | '7d' | '30d';

type MessageReviewFiltersState = {
  query: string;
  customerId: string;
  status: MessageReviewStatus;
  timeRange: MessageReviewTimeRange;
};

type MessageReviewCounts = {
  all: number;
  needsReview: number;
  pendingEdits: number;
  dispatched: number;
  rejected: number;
  failed: number;
};

type MessageReviewPaginationState = {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
};

type CustomerFilterOption = {
  id: string;
  name: string;
};

const queueStatuses = [
  { value: 'all', label: 'All messages', countKey: 'all' },
  { value: 'needs_review', label: 'Needs review', countKey: 'needsReview' },
  { value: 'pending_edit', label: 'Pending edits', countKey: 'pendingEdits' },
  { value: 'dispatched', label: 'Dispatched', countKey: 'dispatched' },
  { value: 'rejected', label: 'Rejected', countKey: 'rejected' },
  { value: 'failed', label: 'Failed', countKey: 'failed' },
] as const;

const timeRanges = [
  { value: 'all', label: 'Any time' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
] as const;

const inputClassName =
  'min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)]';

function getMessagesHref(
  filters: MessageReviewFiltersState,
  status: MessageReviewStatus,
  page: number,
) {
  const searchParams = new URLSearchParams();
  if (filters.query) searchParams.set('q', filters.query);
  if (filters.customerId) searchParams.set('customerId', filters.customerId);
  if (filters.timeRange !== 'all') {
    searchParams.set('timeRange', filters.timeRange);
  }
  if (status !== 'all') searchParams.set('status', status);
  if (page > 1) searchParams.set('page', String(page));

  const query = searchParams.toString();
  return query ? `/messages?${query}` : '/messages';
}

export function MessageReviewFilters({
  filters,
  counts,
  customers,
  pagination,
}: {
  filters: MessageReviewFiltersState;
  counts: MessageReviewCounts;
  customers: CustomerFilterOption[];
  pagination: MessageReviewPaginationState;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [optimisticFilters, setOptimisticFilters] = useOptimistic(
    filters,
    (_current: MessageReviewFiltersState, next: MessageReviewFiltersState) =>
      next,
  );

  function navigate(filtersToApply: MessageReviewFiltersState, page = 1) {
    startTransition(() => {
      setOptimisticFilters(filtersToApply);
      router.push(
        getMessagesHref(filtersToApply, filtersToApply.status, page),
        { scroll: false },
      );
    });
  }

  return (
    <section
      aria-busy={isPending}
      className="mb-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5"
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Message inbox</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Review recent dispatch messages across customers.
          </p>
        </div>
        <p aria-live="polite" className="text-sm text-[var(--muted)]">
          {isPending
            ? 'Updating messages…'
            : `${pagination.totalCount} matching ${
                pagination.totalCount === 1 ? 'message' : 'messages'
              }`}
        </p>
      </header>

      <nav
        aria-label="Message queue status"
        aria-busy={isPending}
        className="mt-4 flex gap-2 overflow-x-auto pb-2"
      >
        {queueStatuses.map(({ value, label, countKey }) => {
          const isSelected = optimisticFilters.status === value;
          return (
            <button
              type="button"
              key={value}
              aria-pressed={isSelected}
              onClick={() => navigate({ ...optimisticFilters, status: value })}
              className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-semibold transition-colors ${
                isSelected
                  ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--brand)]'
              }`}
            >
              {label}
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  isSelected ? 'bg-white/20' : 'bg-[var(--card)]'
                }`}
              >
                {counts[countKey]}
              </span>
            </button>
          );
        })}
      </nav>

      <MessageReviewFilterForm
        key={JSON.stringify(filters)}
        initialFilters={filters}
        customers={customers}
        isPending={isPending}
        onApply={navigate}
      />
    </section>
  );
}

function MessageReviewFilterForm({
  initialFilters,
  customers,
  isPending,
  onApply,
}: {
  initialFilters: MessageReviewFiltersState;
  customers: CustomerFilterOption[];
  isPending: boolean;
  onApply: (filters: MessageReviewFiltersState) => void;
}) {
  const [draftFilters, setDraftFilters] = useState(initialFilters);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(draftFilters);
  }

  function clearFilters() {
    const clearedFilters: MessageReviewFiltersState = {
      query: '',
      customerId: '',
      status: 'all',
      timeRange: 'all',
    };
    setDraftFilters(clearedFilters);
    onApply(clearedFilters);
  }

  return (
    <form
      onSubmit={submitFilters}
      className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(15rem,2fr)_minmax(12rem,1fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_auto_auto]"
    >
      <label className="col-span-2 text-xs font-semibold lg:col-span-1">
        Search messages
        <input
          className={`${inputClassName} mt-1`}
          type="search"
          name="q"
          maxLength={120}
          placeholder="Customer, truck, skid, sender or text"
          value={draftFilters.query}
          onChange={(event) =>
            setDraftFilters((current) => ({
              ...current,
              query: event.target.value,
            }))
          }
        />
      </label>
      <label className="text-xs font-semibold">
        Customer
        <SearchableSelect
          id="message-customer-filter"
          label="Customer"
          options={[
            { value: '', label: 'All customers' },
            ...customers.map((customer) => ({
              value: customer.id,
              label: customer.name,
            })),
          ]}
          value={draftFilters.customerId}
          placeholder="All customers"
          onChange={(customerId) =>
            setDraftFilters((current) => ({
              ...current,
              customerId,
            }))
          }
        />
      </label>
      <label className="text-xs font-semibold">
        Status
        <SearchableSelect
          id="message-status-filter"
          label="Status"
          options={queueStatuses.map(({ value, label }) => ({ value, label }))}
          value={draftFilters.status}
          placeholder="All messages"
          clearable={false}
          onChange={(selectedValue) => {
            const status = queueStatuses.find(
              (item) => item.value === selectedValue,
            )?.value;
            if (status) {
              setDraftFilters((current) => ({ ...current, status }));
            }
          }}
        />
      </label>
      <label className="col-span-2 text-xs font-semibold lg:col-span-1">
        Received
        <SearchableSelect
          id="message-time-range-filter"
          label="Received time"
          options={timeRanges.map(({ value, label }) => ({ value, label }))}
          value={draftFilters.timeRange}
          placeholder="Any time"
          clearable={false}
          onChange={(selectedValue) => {
            const timeRange = timeRanges.find(
              (item) => item.value === selectedValue,
            )?.value;
            if (timeRange) {
              setDraftFilters((current) => ({
                ...current,
                timeRange,
              }));
            }
          }}
        />
      </label>
      <button
        type="submit"
        className="min-h-10 w-full self-end rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-bold text-white lg:w-auto"
      >
        {isPending ? 'Updating…' : 'Filter'}
      </button>
      <button
        type="button"
        onClick={clearFilters}
        className="inline-flex min-h-10 w-full items-center justify-center self-end rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--fg)] lg:w-auto"
      >
        Clear
      </button>
    </form>
  );
}

export function MessageReviewPagination({
  filters,
  pagination,
}: {
  filters: MessageReviewFiltersState;
  pagination: MessageReviewPaginationState;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [optimisticPage, setOptimisticPage] = useOptimistic(
    pagination.page,
    (_current: number, next: number) => next,
  );
  const firstItem =
    pagination.totalCount === 0
      ? 0
      : (pagination.page - 1) * pagination.pageSize + 1;
  const lastItem = Math.min(
    pagination.page * pagination.pageSize,
    pagination.totalCount,
  );

  function navigateToPage(page: number) {
    startTransition(() => {
      setOptimisticPage(page);
      router.push(getMessagesHref(filters, filters.status, page), {
        scroll: false,
      });
    });
  }

  return (
    <nav
      aria-label="Message pages"
      aria-busy={isPending}
      className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3"
    >
      <p className="text-sm text-[var(--muted)]">
        Showing {firstItem}–{lastItem} of {pagination.totalCount}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigateToPage(pagination.page - 1)}
          disabled={pagination.page <= 1 || isPending}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:text-[var(--muted)]"
        >
          Previous
        </button>
        <span aria-live="polite" className="px-2 text-sm text-[var(--muted)]">
          {isPending
            ? `Loading page ${optimisticPage} of ${pagination.totalPages}`
            : `Page ${pagination.page} of ${pagination.totalPages}`}
        </span>
        <button
          type="button"
          onClick={() => navigateToPage(pagination.page + 1)}
          disabled={pagination.page >= pagination.totalPages || isPending}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:text-[var(--muted)]"
        >
          Next
        </button>
      </div>
    </nav>
  );
}
