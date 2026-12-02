import { Suspense } from 'react';
import { connection } from 'next/server';
import { AlertCircle, MessageSquareText } from 'lucide-react';
import { listDispatchMessagesForReviewAction } from '@/actions/messages';
import { DispatchMessageDecision } from './DispatchMessageDecision';

const statusLabels = {
  ok: 'Parsed',
  needs_review: 'Needs review',
  failed: 'Failed',
} as const;

const statusClasses = {
  ok: 'border-[var(--success)]/40 text-[var(--success)]',
  needs_review: 'border-[var(--warning)]/40 text-[var(--warning)]',
  failed: 'border-[var(--critical)]/40 text-[var(--critical)]',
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

export default function DispatchMessageReviewPage() {
  return (
    <main className="min-h-screen px-3 py-4 text-[var(--fg)] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6">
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
          <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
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
          <DispatchMessageReviewContent />
        </Suspense>
      </div>
    </main>
  );
}

async function DispatchMessageReviewContent() {
  await connection();
  const result = await listDispatchMessagesForReviewAction();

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

  if (result.data.messages.length === 0) {
    return (
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-md">
        <h2 className="text-lg font-bold">No processed dispatch messages</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Messages appear here after the message processor has parsed them.
        </p>
      </section>
    );
  }

  return (
    <div className="grid gap-4">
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

        return (
          <article
            key={message.messageId}
            className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5"
          >
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">
                  {message.sourceCustomerName}
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {message.senderName} · {formatReceivedAt(message.receivedAt)}
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-bold ${statusClasses[message.status]}`}
              >
                {statusLabels[message.status]}
              </span>
            </header>

            <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              {message.warnings.length ? (
                <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-[var(--warning)]">
                  {message.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[var(--muted)]">
                  No parsing warnings.
                </p>
              )}
            </section>

            <details className="mt-5 rounded-xl border border-[var(--border)] p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                Original WhatsApp message
              </summary>
              <pre className="mt-3 whitespace-pre-wrap break-words text-sm text-[var(--muted)]">
                {message.text}
              </pre>
            </details>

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
                  {message.pendingEditData?.truckNumber ?? 'Not parsed'} · skid:{' '}
                  {message.pendingEditData?.skidNumber ?? 'Not parsed'} ·
                  customer:{' '}
                  {message.pendingEditData?.customerName ?? 'Not parsed'}
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold">
                    Edited WhatsApp message
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap break-words text-sm text-[var(--muted)]">
                    {message.pendingEditText}
                  </pre>
                </details>
              </section>
            ) : null}

            {message.editDecisionHistory.length > 0 ? (
              <details className="mt-3 rounded-xl border border-[var(--border)] p-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  Previous edit decisions ({message.editDecisionHistory.length})
                </summary>
                <ol className="mt-3 grid gap-3">
                  {message.editDecisionHistory.map((decision, index) => (
                    <li
                      key={`${decision.reviewedAt}-${index}`}
                      className="rounded-lg bg-[var(--bg)] p-3"
                    >
                      <p className="text-sm font-semibold">
                        {decision.decision === 'accepted_destination_change'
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
                        <p className="mt-2 text-xs font-medium">Before</p>
                        <pre className="mt-1 whitespace-pre-wrap break-words text-xs text-[var(--muted)]">
                          {decision.previousText}
                        </pre>
                        <p className="mt-2 text-xs font-medium">Edited</p>
                        <pre className="mt-1 whitespace-pre-wrap break-words text-xs text-[var(--muted)]">
                          {decision.editedText}
                        </pre>
                      </details>
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}

            <DispatchMessageDecision
              messageId={message.messageId}
              reviewStatus={message.reviewStatus}
              movementId={message.movementId}
              rejectionReason={message.rejectionReason}
              hasPendingEdit={Boolean(message.pendingEditText)}
              suggestedEditCustomerId={message.pendingEditCustomerId}
              suggestedTruckId={
                result.data.options.trucks.find(
                  (truck) =>
                    truck.truckNum.trim().toUpperCase() ===
                    details?.truckNumber?.trim().toUpperCase(),
                )?.id ?? ''
              }
              suggestedCustomerId={
                details?.customerResolution?.status === 'matched'
                  ? details.customerResolution.customerId
                  : ''
              }
              suggestedSkidId={
                result.data.options.skids.find(
                  (skid) =>
                    skid.skidNum.trim().toUpperCase() ===
                    details?.skidNumber?.trim().toUpperCase(),
                )?.id ?? ''
              }
              options={result.data.options}
            />
          </article>
        );
      })}
    </div>
  );
}
