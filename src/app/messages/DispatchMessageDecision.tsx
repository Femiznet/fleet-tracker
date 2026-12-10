'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  approveDispatchMessageAction,
  rejectDispatchMessageAction,
  resolveDispatchMessageEditAction,
} from '@/actions/messages';
import { SearchableSelect } from '@/components/SearchableSelect';
import { useToastStore } from '@/stores/toasts';
import { PendingButton } from '@/components/ui/pending-button';

interface DispatchMessageDecisionProps {
  messageId: string;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  movementId: string | null;
  rejectionReason: string | null;
  hasPendingEdit: boolean;
  suggestedEditCustomerId: string;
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
  hasPendingEdit,
  suggestedEditCustomerId,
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
  const [editCustomerId, setEditCustomerId] = useState(suggestedEditCustomerId);
  const [editRejectionReason, setEditRejectionReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const notify = useToastStore((state) => state.showToast);

  async function resolveMessageEdit(
    input:
      | {
          messageId: string;
          decision: 'apply_destination';
          customerId: string;
        }
      | { messageId: string; decision: 'reject'; reason: string },
  ) {
    setEditError(null);
    setIsEditSubmitting(true);

    try {
      const result = await resolveDispatchMessageEditAction(input);
      if (!result.success) {
        setEditError(result.error.error);
        return;
      }

      router.refresh();
    } catch (caught) {
      setEditError(
        caught instanceof Error
          ? caught.message
          : 'Could not resolve the edited message.',
      );
    } finally {
      setIsEditSubmitting(false);
    }
  }

  if (reviewStatus === 'approved') {
    return (
      <>
        <section className="mt-5 rounded-xl border border-[var(--success)]/40 p-3">
          <h3 className="text-sm font-bold text-[var(--success)]">
            Dispatch created
          </h3>
          <p className="mt-1 break-all text-xs text-[var(--muted)]">
            Movement {movementId}
          </p>
        </section>
        {hasPendingEdit ? (
          <section className="mt-3 rounded-xl border border-[var(--warning)]/50 p-3">
            <h3 className="text-sm font-bold">Resolve edited message</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Applying changes only the destination. The linked dispatch must
              still be in transit, and the edited truck and skid must match.
            </p>
            <label className="mt-3 block text-xs font-semibold">
              Updated customer destination
              <SearchableSelect
                id={`edit-customer-${messageId}`}
                label="Updated customer destination"
                options={options.customers.map((customer) => ({
                  value: customer.id,
                  label: `${customer.geofenceName} (${customer.name})`,
                }))}
                value={editCustomerId}
                placeholder="Choose customer geofence"
                className="mt-1 w-full"
                onChange={setEditCustomerId}
                disabled={isEditSubmitting}
              />
            </label>
            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
              <label className="text-xs font-semibold">
                Reason for rejecting the edit
                <input
                  className={fieldClassName}
                  value={editRejectionReason}
                  onChange={(event) =>
                    setEditRejectionReason(event.target.value)
                  }
                  maxLength={500}
                  disabled={isEditSubmitting}
                />
              </label>
              <PendingButton
                pending={isEditSubmitting}
                pendingLabel="Saving..."
                idleLabel="Apply destination change"
                type="button"
                className="min-h-10 rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() =>
                  void resolveMessageEdit({
                    messageId,
                    decision: 'apply_destination',
                    customerId: editCustomerId,
                  })
                }
                disabled={isEditSubmitting || !editCustomerId}
              />
              <PendingButton
                pending={isEditSubmitting}
                pendingLabel="Saving..."
                idleLabel="Reject edit"
                type="button"
                className="min-h-10 rounded-lg border border-[var(--critical)]/50 px-4 py-2 text-sm font-bold text-[var(--critical)] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() =>
                  void resolveMessageEdit({
                    messageId,
                    decision: 'reject',
                    reason: editRejectionReason.trim(),
                  })
                }
                disabled={isEditSubmitting || !editRejectionReason.trim()}
              />
            </div>
            {editError ? (
              <p role="alert" className="mt-3 text-sm text-[var(--critical)]">
                {editError}
              </p>
            ) : null}
          </section>
        ) : null}
      </>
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

      const truckNumber = options.trucks.find(
        (truck) => truck.id === truckId,
      )?.truckNum;
      const customer = options.customers.find(
        (customer) => customer.id === customerId,
      );
      const skidNumber = options.skids.find(
        (skid) => skid.id === skidIdOut,
      )?.skidNum;
      notify(
        'success',
        result.data.alreadyApproved
          ? `This WhatsApp message already dispatched skid ${skidNumber ?? skidIdOut} to ${customer?.name ?? 'the selected customer'}.`
          : `Skid ${skidNumber ?? skidIdOut} dispatched to ${customer?.name ?? 'the selected customer'} by truck ${truckNumber ?? truckId}.`,
      );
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
          <SearchableSelect
            id={`dispatch-truck-${messageId}`}
            label="Truck"
            options={options.trucks.map((truck) => ({
              value: truck.id,
              label: truck.truckNum,
            }))}
            value={truckId}
            placeholder="Choose truck"
            className="mt-1 w-full"
            onChange={setTruckId}
            disabled={isSubmitting}
          />
        </label>

        <label className="text-xs font-semibold">
          Customer geofence
          <SearchableSelect
            id={`dispatch-customer-${messageId}`}
            label="Customer geofence"
            options={options.customers.map((customer) => ({
              value: customer.id,
              label: `${customer.geofenceName} (${customer.name})`,
            }))}
            value={customerId}
            placeholder="Choose customer"
            className="mt-1 w-full"
            onChange={setCustomerId}
            disabled={isSubmitting}
          />
        </label>

        <label className="text-xs font-semibold">
          Skid
          <SearchableSelect
            id={`dispatch-skid-${messageId}`}
            label="Skid"
            options={options.skids.map((skid) => ({
              value: skid.id,
              label: skid.skidNum,
            }))}
            value={skidIdOut}
            placeholder="Choose skid"
            className="mt-1 w-full"
            onChange={setSkidIdOut}
            disabled={isSubmitting}
          />
        </label>

        <label className="text-xs font-semibold">
          Tracking
          <SearchableSelect
            id={`dispatch-tracking-${messageId}`}
            label="Tracking"
            options={[
              { value: 'live', label: 'Live' },
              { value: 'manual', label: 'Manual' },
            ]}
            value={trackingMode}
            placeholder="Live"
            clearable={false}
            className="mt-1 w-full"
            onChange={(value) =>
              setTrackingMode(value === 'manual' ? 'manual' : 'live')
            }
            disabled={isSubmitting}
          />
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
        <PendingButton
          pending={isSubmitting}
          pendingLabel="Saving..."
          idleLabel="Approve and create dispatch"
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
        />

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
