'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  approveDispatchMessageAction,
  rejectDispatchMessageAction,
} from '@/actions/messages';

interface DispatchMessageDecisionProps {
  messageId: string;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  movementId: string | null;
  rejectionReason: string | null;
  suggestedTruckId: string;
  suggestedCustomerId: string;
  suggestedSkidId: string;
  options: {
    trucks: { id: string; truckNum: string }[];
    customers: { id: string; name: string; geofenceName: string }[];
    skids: { id: string; skidNum: string }[];
  };
}

const fieldClassName =
  'mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)]';

export function DispatchMessageDecision({
  messageId,
  reviewStatus,
  movementId,
  rejectionReason,
  suggestedTruckId,
  suggestedCustomerId,
  suggestedSkidId,
  options,
}: DispatchMessageDecisionProps) {
  const router = useRouter();
  const [truckId, setTruckId] = useState(suggestedTruckId);
  const [customerId, setCustomerId] = useState(suggestedCustomerId);
  const [skidIdOut, setSkidIdOut] = useState(suggestedSkidId);
  const [trackingMode, setTrackingMode] = useState<'live' | 'manual'>('live');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (reviewStatus === 'approved') {
    return (
      <section className="mt-5 rounded-xl border border-[var(--success)]/40 p-3">
        <h3 className="text-sm font-bold text-[var(--success)]">
          Dispatch created
        </h3>
        <p className="mt-1 break-all text-xs text-[var(--muted)]">
          Movement {movementId}
        </p>
      </section>
    );
  }

  if (reviewStatus === 'rejected') {
    return (
      <section className="mt-5 rounded-xl border border-[var(--critical)]/40 p-3">
        <h3 className="text-sm font-bold text-[var(--critical)]">
          Message rejected
        </h3>
        {rejectionReason ? (
          <p className="mt-1 text-sm text-[var(--muted)]">{rejectionReason}</p>
        ) : null}
      </section>
    );
  }

  async function approveDispatch() {
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await approveDispatchMessageAction({
        messageId,
        truckId,
        customerId,
        skidIdOut,
        trackingMode,
      });

      if (!result.success) {
        setError(result.error.error);
        return;
      }

      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not approve this dispatch.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function rejectDispatch() {
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await rejectDispatchMessageAction({ messageId, reason });

      if (!result.success) {
        setError(result.error.error);
        return;
      }

      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not reject this message.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="mt-5 rounded-xl border border-[var(--border)] p-3">
      <h3 className="text-sm font-bold">Review decision</h3>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Confirm the selections before creating a dispatch. Fleet rules are
        checked again when it is created.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold">
          Truck
          <select
            className={fieldClassName}
            value={truckId}
            onChange={(event) => setTruckId(event.target.value)}
            disabled={isSubmitting}
          >
            <option value="">Choose truck</option>
            {options.trucks.map((truck) => (
              <option key={truck.id} value={truck.id}>
                {truck.truckNum}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-semibold">
          Customer geofence
          <select
            className={fieldClassName}
            value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
            disabled={isSubmitting}
          >
            <option value="">Choose customer</option>
            {options.customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.geofenceName} ({customer.name})
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-semibold">
          Skid
          <select
            className={fieldClassName}
            value={skidIdOut}
            onChange={(event) => setSkidIdOut(event.target.value)}
            disabled={isSubmitting}
          >
            <option value="">Choose skid</option>
            {options.skids.map((skid) => (
              <option key={skid.id} value={skid.id}>
                {skid.skidNum}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-semibold">
          Tracking
          <select
            className={fieldClassName}
            value={trackingMode}
            onChange={(event) =>
              setTrackingMode(
                event.target.value === 'manual' ? 'manual' : 'live',
              )
            }
            disabled={isSubmitting}
          >
            <option value="live">Live</option>
            <option value="manual">Manual</option>
          </select>
        </label>
      </div>

      {options.trucks.length === 0 ? (
        <p role="status" className="mt-3 text-xs text-[var(--warning)]">
          No eligible trucks are currently available.
        </p>
      ) : null}
      {options.skids.length === 0 ? (
        <p role="status" className="mt-1 text-xs text-[var(--warning)]">
          No loaded company skids are currently available at the plant.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--critical)]">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <button
          type="button"
          className="rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          onClick={approveDispatch}
          disabled={
            isSubmitting ||
            !truckId ||
            !customerId ||
            !skidIdOut ||
            options.trucks.length === 0 ||
            options.customers.length === 0 ||
            options.skids.length === 0
          }
        >
          {isSubmitting ? 'Saving…' : 'Approve and create dispatch'}
        </button>

        <label className="min-w-56 flex-1 text-xs font-semibold">
          Rejection reason
          <input
            className={fieldClassName}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            disabled={isSubmitting}
          />
        </label>
        <button
          type="button"
          className="rounded-lg border border-[var(--critical)]/50 px-4 py-2 text-sm font-bold text-[var(--critical)] disabled:cursor-not-allowed disabled:opacity-50"
          onClick={rejectDispatch}
          disabled={isSubmitting || !reason.trim()}
        >
          Reject
        </button>
      </div>
    </section>
  );
}
