import { Suspense } from 'react';
import { connection } from 'next/server';
import Link from 'next/link';
import { AlertCircle, ChevronDown, MessageSquareText } from 'lucide-react';
import { z } from 'zod';
import { listDispatchMessagesForReviewAction } from '@/actions/messages';
import { SafePackage } from '@/components/ui/safe-package';
import { matchDispatchAssetNumber } from '@/generated/messages-feature';
import { DispatchMessageDecision } from './DispatchMessageDecision';
import { MessageDeletionControl } from './MessageDeletionControl';
import {
  MessageReviewFilters,
  MessageReviewPagination,
} from './MessageReviewFilters';
import {
  getDispatchReviewBadge,
  type DispatchReviewBadge,
} from './review-status';

const queueStatusSchema = z.enum([
  'all',
  'needs_review',
  'pending_edit',
  'dispatched',
  'rejected',
  'failed',
]);

const timeRangeSchema = z.enum(['all', '24h', '7d', '30d']);

const badgeLabels: Record<DispatchReviewBadge, string> = {
  needs_review: 'Needs review',
  pending_edit: 'Edit pending',
  dispatched: 'Dispatch created',
  rejected: 'Rejected',
  failed: 'Failed',
  parsed: 'Parsed',
};

const badgeClasses: Record<DispatchReviewBadge, string> = {
  needs_review: 'border-[var(--warning)]/40 text-[var(--warning)]',
  pending_edit:
    'border-[var(--warning)]/50 bg-[var(--warning)]/10 text-[var(--warning)]',
  dispatched: 'border-[var(--success)]/40 text-[var(--success)]',
  rejected: 'border-[var(--critical)]/40 text-[var(--critical)]',
  failed: 'border-[var(--critical)]/40 text-[var(--critical)]',
  parsed: 'border-[var(--success)]/40 text-[var(--success)]',
} as const;

function formatReceivedAt(value: string | null) {
  return value
    ? new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Lagos',
      }).format(new Date(value))
    : 'Received time unavailable';
}

function getSuggestedAssetId(
  input: string | null | undefined,
  candidates: { id: string; number: string }[],
) {
  if (!input) return '';
  const match = matchDispatchAssetNumber(input, candidates);
  return match.status === 'matched' ? match.id : '';
}

type MessageReviewSearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

type MessageReviewPageFilters = {
  query: string;
  customerId?: string;
  status: z.infer<typeof queueStatusSchema>;
  timeRange: z.infer<typeof timeRangeSchema>;
  page: number;
};

function firstSearchValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function parsePageFilters(
  searchParams: Record<string, string | string[] | undefined>,
): MessageReviewPageFilters {
  const parsedCustomerId = z
    .string()
    .uuid()
    .safeParse(firstSearchValue(searchParams.customerId));
  const parsedPage = z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .safeParse(firstSearchValue(searchParams.page));

  return {
    query: firstSearchValue(searchParams.q).trim().slice(0, 120),
    customerId: parsedCustomerId.success ? parsedCustomerId.data : undefined,
    status: queueStatusSchema
      .catch('all')
      .parse(firstSearchValue(searchParams.status)),
    timeRange: timeRangeSchema
      .catch('all')
      .parse(firstSearchValue(searchParams.timeRange)),
    page: parsedPage.success ? parsedPage.data : 1,
  };
}

export default function DispatchMessageReviewPage({
  searchParams,
}: {
  searchParams: MessageReviewSearchParams;
}) {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1600px]">
        <header className="mb-4 sm:mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Operations
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-4xl">
            <MessageSquareText
              aria-hidden="true"
              size={25}
              className="shrink-0"
            />
            WhatsApp dispatch review
          </h1>
          <p className="mt-2 hidden max-w-3xl text-sm text-[var(--muted)] sm:block">
            Inspect the original message, parsed dispatch fields, and validation
            warnings. Confirm the fleet selections to approve and create a
            dispatch, or reject the message.
          </p>
        </header>

        <Suspense
          fallback={
            <section
              aria-live="polite"
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)] shadow-md"
            >
              Loading dispatch messages…
            </section>
          }
        >
          <DispatchMessageReviewContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function DispatchMessageReviewContent({
  searchParams,
}: {
  searchParams: MessageReviewSearchParams;
}) {
  await connection();
  const filters = parsePageFilters(await searchParams);
  const result = await listDispatchMessagesForReviewAction(filters);

  if (!result.success) {
    return (
      <section
        role="alert"
        className="flex items-start gap-3 rounded-2xl border border-[var(--critical)]/40 bg-[var(--card)] p-5 text-sm shadow-md"
      >
        <AlertCircle
          aria-hidden="true"
          size={19}
          className="mt-0.5 shrink-0 text-[var(--critical)]"
        />
        <div>
          <h2 className="font-bold">Dispatch messages could not be loaded</h2>
          <p className="mt-1 text-[var(--muted)]">{result.error.error}</p>
        </div>
      </section>
    );
  }

  const truckCandidates = result.data.options.trucks.map((truck) => ({
    id: truck.id,
    number: truck.truckNum,
    aliases: truck.slugNum ? [truck.slugNum] : [],
  }));
  const skidCandidates = result.data.options.skids.map((skid) => ({
    id: skid.id,
    number: skid.skidNum,
  }));
  const filterState = {
    query: filters.query,
    customerId: filters.customerId ?? '',
    status: filters.status,
    timeRange: filters.timeRange,
  };
  const filterControls = (
    <SafePackage
      fallback={
        <section
          role="alert"
          className="mb-5 rounded-2xl border border-[var(--critical)]/40 bg-[var(--card)] p-4 text-sm text-[var(--muted)]"
        >
          Message filters could not be displayed.
        </section>
      }
    >
      <MessageReviewFilters
        filters={filterState}
        counts={result.data.counts}
        customers={result.data.options.customersForFilter}
        pagination={result.data.pagination}
      />
    </SafePackage>
  );
  const bulkDeleteControl = (
    <div className="mb-3 flex justify-end">
      <SafePackage
        fallback={
          <p role="alert" className="text-sm text-[var(--critical)]">
            Message deletion controls could not be displayed.
          </p>
        }
      >
        <MessageDeletionControl mode="all" />
      </SafePackage>
    </div>
  );
  const hasActiveFilters = Boolean(
    filters.query ||
    filters.customerId ||
    filters.status !== 'all' ||
    filters.timeRange !== 'all',
  );

  if (result.data.messages.length === 0) {
    return (
      <>
        {filterControls}
        {bulkDeleteControl}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
          <h2 className="text-lg font-bold">
            {hasActiveFilters
              ? 'No messages match these filters'
              : 'No dispatch messages yet'}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {hasActiveFilters
              ? 'Try a different search, customer, status, or date range.'
              : 'New dispatch messages will appear here after processing.'}
          </p>
          {hasActiveFilters ? (
            <Link
              href="/messages"
              className="mt-4 inline-flex text-sm font-semibold text-[var(--brand)]"
            >
              Clear filters
            </Link>
          ) : null}
        </section>
      </>
    );
  }

  return (
    <>
      {filterControls}
      {bulkDeleteControl}
      <div className="grid gap-3">
        {result.data.messages.map((message) => {
          const details =
            message.data && 'truckNumber' in message.data ? message.data : null;
          const resolvedCustomer =
            details?.customerResolution?.status === 'matched'
              ? details.customerResolution.geofenceName
              : null;
          const fields = [
            ['Truck', details?.truckNumber],
            ['Skid', details?.skidNumber],
            ['Driver', details?.driverName],
            ['Customer in message', details?.customerName],
            ['Matched customer geofence', resolvedCustomer],
            ['Dispatch date', details?.dateOut],
            ['Dispatch time', details?.timeOut],
            ['Driver contact', details?.driverContact],
          ] as const;
          const badge = getDispatchReviewBadge({
            status: message.status,
            reviewStatus: message.reviewStatus,
            hasPendingEdit: Boolean(message.pendingEditText),
          });
          const parserStatus = message.warnings.find((warning) =>
            warning.startsWith('parser_'),
          );
          const isReadyForManualDispatch = message.warnings.includes(
            'ready_for_manual_dispatch',
          );
          const validationWarnings = message.warnings.filter(
            (warning) =>
              !warning.startsWith('parser_') &&
              warning !== 'ready_for_manual_dispatch',
          );

          return (
            <article
              key={message.messageId}
              className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-sm"
            >
              <details
                className="group"
                open={Boolean(message.pendingEditText)}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold sm:text-lg">
                        {message.sourceCustomerName}
                      </h2>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs font-bold ${badgeClasses[badge]}`}
                      >
                        {badgeLabels[badge]}
                      </span>
                      {parserStatus ? (
                        <span className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-semibold text-[var(--muted)]">
                          {parserStatus.startsWith('parser_ai_verified:')
                            ? `AI parsed · ${parserStatus.slice('parser_ai_verified:'.length)}`
                            : `Regex fallback · ${parserStatus.slice('parser_regex_fallback:'.length)}`}
                        </span>
                      ) : null}
                      {isReadyForManualDispatch ? (
                        <span className="rounded-full border border-[var(--success)]/40 px-2.5 py-1 text-xs font-bold text-[var(--success)]">
                          Ready for dispatch
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {formatReceivedAt(message.receivedAt)} ·{' '}
                      {message.senderName}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                      <span>
                        Truck{' '}
                        <strong className="font-semibold text-[var(--fg)]">
                          {details?.truckNumber ?? 'Not parsed'}
                        </strong>
                      </span>
                      <span>
                        Skid{' '}
                        <strong className="font-semibold text-[var(--fg)]">
                          {details?.skidNumber ?? 'Not parsed'}
                        </strong>
                      </span>
                      <span>
                        Customer{' '}
                        <strong className="font-semibold text-[var(--fg)]">
                          {resolvedCustomer ??
                            details?.customerName ??
                            'Unmatched'}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    aria-hidden="true"
                    size={20}
                    className="shrink-0 text-[var(--muted)] transition-transform group-open:rotate-180"
                  />
                </summary>

                <div className="border-t border-[var(--border)] px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
                  <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {fields.map(([label, value]) => (
                      <div
                        key={label}
                        className="min-w-0 rounded-xl bg-[var(--bg)] p-3"
                      >
                        <dt className="text-xs font-semibold text-[var(--muted)]">
                          {label}
                        </dt>
                        <dd className="mt-1 break-words text-sm font-medium">
                          {value || 'Not parsed'}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <section className="mt-5">
                    <h3 className="text-sm font-bold">Validation warnings</h3>
                    {isReadyForManualDispatch ? (
                      <p
                        role="status"
                        className="mt-2 rounded-lg border border-[var(--success)]/40 bg-[var(--success)]/5 p-3 text-sm text-[var(--success)]"
                      >
                        Truck, skid, and customer geofence matched database
                        records. This customer uses manual dispatch, so the
                        message is ready for approval.
                      </p>
                    ) : null}
                    {validationWarnings.length ? (
                      <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-[var(--warning)]">
                        {validationWarnings.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-[var(--muted)]">
                        No issues with the truck, skid, or customer geofence.
                      </p>
                    )}
                  </section>

                  {!message.pendingEditText ? (
                    <details className="mt-5 rounded-xl border border-[var(--border)] p-3">
                      <summary className="cursor-pointer text-sm font-semibold">
                        Original WhatsApp message
                      </summary>
                      <pre className="mt-3 whitespace-pre-wrap break-words text-sm text-[var(--muted)]">
                        {message.text}
                      </pre>
                    </details>
                  ) : null}

                  {message.pendingEditText ? (
                    <section
                      role="alert"
                      className="mt-5 rounded-xl border border-[var(--warning)]/50 bg-[var(--warning)]/5 p-3"
                    >
                      <h3 className="text-sm font-bold text-[var(--warning)]">
                        Edited message pending review
                      </h3>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        The existing dispatch has not been changed. Edited at{' '}
                        {formatReceivedAt(message.pendingEditAt)}.
                      </p>
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        Parsed truck:{' '}
                        {message.pendingEditData?.truckNumber ?? 'Not parsed'} ·
                        skid:{' '}
                        {message.pendingEditData?.skidNumber ?? 'Not parsed'} ·
                        customer:{' '}
                        {message.pendingEditData?.customerName ?? 'Not parsed'}
                      </p>
                      <MessageTextComparison
                        beforeLabel="Original WhatsApp message"
                        afterLabel="Edited WhatsApp message"
                        beforeText={message.text}
                        afterText={message.pendingEditText}
                      />
                    </section>
                  ) : null}

                  {message.editDecisionHistory.length > 0 ? (
                    <details className="mt-3 rounded-xl border border-[var(--border)] p-3">
                      <summary className="cursor-pointer text-sm font-semibold">
                        Previous edit decisions (
                        {message.editDecisionHistory.length})
                      </summary>
                      <ol className="mt-3 grid gap-3">
                        {message.editDecisionHistory.map((decision, index) => (
                          <li
                            key={`${decision.reviewedAt}-${index}`}
                            className="rounded-lg bg-[var(--bg)] p-3"
                          >
                            <p className="text-sm font-semibold">
                              {decision.decision ===
                              'accepted_destination_change'
                                ? 'Destination change applied'
                                : 'Edit rejected'}{' '}
                              · {formatReceivedAt(decision.reviewedAt)}
                            </p>
                            {decision.reason ? (
                              <p className="mt-1 text-sm text-[var(--muted)]">
                                {decision.reason}
                              </p>
                            ) : null}
                            <details className="mt-2">
                              <summary className="cursor-pointer text-xs font-semibold">
                                Compare message text
                              </summary>
                              <MessageTextComparison
                                beforeLabel="Before"
                                afterLabel="Edited"
                                beforeText={decision.previousText}
                                afterText={decision.editedText}
                              />
                            </details>
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : null}

                  <SafePackage
                    fallback={
                      <p
                        role="alert"
                        className="mt-5 text-sm text-[var(--critical)]"
                      >
                        Review controls could not be displayed.
                      </p>
                    }
                  >
                    <DispatchMessageDecision
                      messageId={message.messageId}
                      reviewStatus={message.reviewStatus}
                      movementId={message.movementId}
                      rejectionReason={message.rejectionReason}
                      hasPendingEdit={Boolean(message.pendingEditText)}
                      suggestedEditCustomerId={message.pendingEditCustomerId}
                      suggestedTruckId={getSuggestedAssetId(
                        details?.truckNumber,
                        truckCandidates,
                      )}
                      suggestedCustomerId={
                        details?.customerResolution?.status === 'matched'
                          ? details.customerResolution.customerId
                          : ''
                      }
                      suggestedSkidId={getSuggestedAssetId(
                        details?.skidNumber,
                        skidCandidates,
                      )}
                      options={result.data.options}
                    />
                  </SafePackage>
                </div>
              </details>
              <div className="flex justify-end border-t border-[var(--border)] px-4 py-3 sm:px-5">
                <SafePackage
                  fallback={
                    <p role="alert" className="text-sm text-[var(--critical)]">
                      This message could not be deleted.
                    </p>
                  }
                >
                  <MessageDeletionControl
                    mode="single"
                    messageId={message.messageId}
                  />
                </SafePackage>
              </div>
            </article>
          );
        })}
      </div>
      <SafePackage
        fallback={
          <p role="alert" className="mt-5 text-sm text-[var(--critical)]">
            Message pagination could not be displayed.
          </p>
        }
      >
        <MessageReviewPagination
          filters={filterState}
          pagination={result.data.pagination}
        />
      </SafePackage>
    </>
  );
}

function MessageTextComparison({
  beforeLabel,
  afterLabel,
  beforeText,
  afterText,
}: {
  beforeLabel: string;
  afterLabel: string;
  beforeText: string;
  afterText: string;
}) {
  return (
    <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
      <section className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
          {beforeLabel}
        </h4>
        <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--fg)] sm:text-sm">
          {beforeText}
        </pre>
      </section>
      <section className="min-w-0 rounded-lg border border-[var(--warning)]/40 bg-[var(--bg)] p-3">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--warning)]">
          {afterLabel}
        </h4>
        <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--fg)] sm:text-sm">
          {afterText}
        </pre>
      </section>
    </div>
  );
}
