'use client';

import { useState } from 'react';
import {
  changeDispatchDestinationAction,
  listDispatchDestinationCustomersAction,
} from '@/actions/movements';
import { announceFleetDataChanged } from '@/lib/events/fleet-data-events';
import { useToastStore } from '@/stores/toasts';
import { PendingButton } from '@/components/ui/pending-button';

interface DestinationCustomer {
  id: string;
  name: string;
  geofenceName: string;
}

export function ChangeDispatchDestination({
  movementId,
  currentCustomerId,
  currentDestination,
}: {
  movementId: string;
  currentCustomerId: string;
  currentDestination: string;
}) {
  const notify = useToastStore((state) => state.showToast);
  const [customers, setCustomers] = useState<DestinationCustomer[]>([]);
  const [customerId, setCustomerId] = useState(currentCustomerId);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openForm() {
    setCustomerId(currentCustomerId);
    setIsOpen(true);
    setError(null);
    if (customers.length > 0) return;

    setIsLoadingCustomers(true);
    try {
      const result = await listDispatchDestinationCustomersAction();
      if (!result.success) {
        setError(result.error.error);
        return;
      }
      setCustomers(result.data);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not load customer geofences.',
      );
    } finally {
      setIsLoadingCustomers(false);
    }
  }

  async function saveDestination() {
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await changeDispatchDestinationAction(movementId, {
        customerId,
      });
      if (!result.success) {
        setError(result.error.error);
        return;
      }

      announceFleetDataChanged();
      notify('success', `Destination changed to ${result.data.destination}.`);
      setIsOpen(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not change dispatch destination.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span className="font-semibold">Destination:</span>{' '}
          {currentDestination}
        </p>
        {!isOpen ? (
          <button
            type="button"
            className="min-h-9 rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm font-semibold hover:bg-[var(--bg)]"
            onClick={() => void openForm()}
          >
            Change destination
          </button>
        ) : null}
      </div>

      {isOpen ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
          <label className="text-xs font-semibold">
            New customer geofence
            <select
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)]"
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
              disabled={isLoadingCustomers || isSubmitting}
            >
              <option value="">Choose customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.geofenceName} ({customer.name})
                </option>
              ))}
            </select>
          </label>
          <PendingButton
            pending={isSubmitting}
            pendingLabel="Saving..."
            idleLabel="Update destination"
            type="button"
            className="min-h-10 rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void saveDestination()}
            disabled={
              isLoadingCustomers ||
              !customerId ||
              customerId === currentCustomerId
            }
          />
          <button
            type="button"
            className="min-h-10 rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-semibold"
            onClick={() => {
              setIsOpen(false);
              setCustomerId(currentCustomerId);
              setError(null);
            }}
            disabled={isSubmitting}
          >
            Cancel
          </button>
        </div>
      ) : null}
      {isOpen && customers.length === 0 && !isLoadingCustomers && !error ? (
        <p role="status" className="mt-2 text-xs text-[var(--warning)]">
          No active customer geofences are available.
        </p>
      ) : null}

      {isLoadingCustomers ? (
        <p role="status" className="mt-2 text-xs text-[var(--muted)]">
          Loading customer geofences…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-[var(--critical)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
