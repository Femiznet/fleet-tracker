'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, X } from 'lucide-react';
import {
  closeAllActiveMovementsAction,
  getCloseAllMovementsPreviewAction,
} from '@/actions/movements';
import { PendingButton } from '@/components/ui/pending-button';
import type {
  CloseAllMovementsPreview,
  CloseAllMovementsResult,
} from '@/generated/movements-feature';
import { announceFleetDataChanged } from '@/lib/events/fleet-data-events';
import { useToastStore } from '@/stores/toasts';

type ReturnedSkidState = 'empty' | 'loaded';

export function CloseAllMovementsControl() {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [preview, setPreview] = useState<CloseAllMovementsPreview | null>(null);
  const [message, setMessage] = useState('');
  const [manualConfirmations, setManualConfirmations] = useState<string[]>([]);
  const [returnedSkidStates, setReturnedSkidStates] = useState<
    Record<string, ReturnedSkidState>
  >({});
  const [result, setResult] = useState<CloseAllMovementsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const notify = useToastStore((state) => state.showToast);

  async function loadPreview() {
    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await getCloseAllMovementsPreviewAction();
      if (!response.success) {
        setError(response.error.error);
        return;
      }
      setPreview(response.data);
      setManualConfirmations([]);
      setReturnedSkidStates({});
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not load active movements.',
      );
    } finally {
      setIsLoading(false);
    }
  }

  function openPanel() {
    setIsOpen(true);
    void loadPreview();
  }

  function toggleManualConfirmation(movementId: string) {
    setManualConfirmations((current) =>
      current.includes(movementId)
        ? current.filter((id) => id !== movementId)
        : [...current, movementId],
    );
  }

  function willComplete(
    item: CloseAllMovementsPreview['items'][number],
  ): boolean {
    if (item.type !== 'dispatch' && item.type !== 'pickup') return false;
    return item.trackingMode === 'manual'
      ? manualConfirmations.includes(item.movementId)
      : item.suggestedAction === 'complete';
  }

  const requiresSkidState = preview?.items.some(
    (item) =>
      Boolean(item.incomingSkidId) &&
      willComplete(item) &&
      !returnedSkidStates[item.movementId],
  );
  const canClose =
    Boolean(preview?.items.length) &&
    message.trim().length > 0 &&
    !requiresSkidState;

  async function closeAll() {
    if (!preview || !canClose) return;
    if (
      !window.confirm(
        `Close all ${preview.items.length} active movements? The shared message will be saved as the completion note or cancellation reason.`,
      )
    ) {
      return;
    }

    setError(null);
    setIsClosing(true);

    try {
      const response = await closeAllActiveMovementsAction({
        message: message.trim(),
        expectedMovementIds: preview.items.map((item) => item.movementId),
        manualPlantConfirmationIds: manualConfirmations,
        returnedSkidStates: Object.entries(returnedSkidStates).map(
          ([movementId, state]) => ({ movementId, state }),
        ),
      });

      if (!response.success) {
        setError(response.error.error);
        return;
      }

      setResult(response.data);
      const allClosedSuccessfully = response.data.outcomes.every(
        (outcome) => outcome.status !== 'failed',
      );
      if (allClosedSuccessfully) {
        setIsOpen(false);
      }
      announceFleetDataChanged();
      notify(
        'success',
        `Closed ${
          response.data.outcomes.filter(
            (outcome) => outcome.status !== 'failed',
          ).length
        } movements.`,
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not close all movements.',
      );
    } finally {
      setIsClosing(false);
    }
  }

  const completedCount =
    result?.outcomes.filter((outcome) => outcome.status === 'completed')
      .length ?? 0;
  const cancelledCount =
    result?.outcomes.filter((outcome) => outcome.status === 'cancelled')
      .length ?? 0;
  const failedCount =
    result?.outcomes.filter((outcome) => outcome.status === 'failed').length ??
    0;

  return (
    <div className="w-full">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={openPanel}
          aria-expanded={isOpen}
          className="inline-flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border border-[var(--critical)]/50 px-4 py-2 text-sm font-bold text-[var(--critical)] transition-all hover:bg-[var(--critical)]/5 sm:w-auto"
        >
          Close all movements
          <ChevronDown
            aria-hidden="true"
            size={17}
            className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {isOpen ? (
        <section
          aria-labelledby="close-all-movements-title"
          aria-busy={isLoading || isClosing}
          className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
        >
          <header className="flex items-start justify-between gap-3">
            <div>
              <h3
                id="close-all-movements-title"
                className="text-base font-bold"
              >
                Close all active movements
              </h3>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Live movements at the plant are completed. Other live movements
                and unsupported types are cancelled. Manual movements require
                explicit plant-arrival confirmation.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close panel"
              onClick={() => setIsOpen(false)}
              className="grid size-9 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--fg)]"
            >
              <X aria-hidden="true" size={17} />
            </button>
          </header>

          {isLoading ? (
            <p role="status" className="mt-4 text-sm text-[var(--muted)]">
              Loading active movements…
            </p>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-[var(--critical)]/40 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
            >
              {error}
            </p>
          ) : null}

          {!isLoading && preview?.items.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">
              No active movements to close.
            </p>
          ) : null}

          {!isLoading && preview && preview.items.length > 0 ? (
            <>
              <label className="mt-4 block text-sm font-semibold">
                Shared completion note / cancellation reason
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={500}
                  rows={3}
                  required
                  placeholder="Enter the message to save on every movement"
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm font-normal text-[var(--fg)]"
                />
              </label>

              <div className="mt-4 grid max-h-[55vh] gap-3 overflow-y-auto overscroll-contain pr-1 sm:max-h-[60vh]">
                {preview.items.map((item) => {
                  const isManualPlantCandidate =
                    item.trackingMode === 'manual' &&
                    (item.type === 'dispatch' || item.type === 'pickup');
                  const manualConfirmed = manualConfirmations.includes(
                    item.movementId,
                  );
                  const complete = willComplete(item);

                  return (
                    <article
                      key={item.movementId}
                      className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold">{item.truckNum}</p>
                          <p className="text-xs text-[var(--muted)]">
                            {item.type} · {item.trackingMode} tracking ·{' '}
                            {item.currentLocation}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-1 text-xs font-bold ${
                            complete
                              ? 'border-[var(--success)]/40 text-[var(--success)]'
                              : 'border-[var(--warning)]/40 text-[var(--warning)]'
                          }`}
                        >
                          {complete ? 'Complete' : 'Cancel'}
                        </span>
                      </div>

                      {item.trackingMode === 'live' ? (
                        <p className="mt-2 text-xs text-[var(--muted)]">
                          Last GPS: {item.gpsCurrentLocation ?? 'Unavailable'} ·{' '}
                          {item.gpsLocationUpdatedAt
                            ? new Date(
                                item.gpsLocationUpdatedAt,
                              ).toLocaleString()
                            : 'No GPS timestamp'}
                        </p>
                      ) : null}

                      {isManualPlantCandidate ? (
                        <label className="mt-3 flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold">
                          <input
                            type="checkbox"
                            checked={manualConfirmed}
                            onChange={() =>
                              toggleManualConfirmation(item.movementId)
                            }
                            className="size-4"
                          />
                          Confirmed at GASTECH PLANT
                        </label>
                      ) : null}

                      {item.incomingSkidId && complete ? (
                        <label className="mt-3 block text-xs font-semibold">
                          Returned skid state · {item.incomingSkidNum}
                          <select
                            value={returnedSkidStates[item.movementId] ?? ''}
                            onChange={(event) => {
                              const state = event.target.value;
                              if (state === 'empty' || state === 'loaded') {
                                setReturnedSkidStates((current) => ({
                                  ...current,
                                  [item.movementId]: state,
                                }));
                              }
                            }}
                            className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm"
                          >
                            <option value="">Choose empty or loaded</option>
                            <option value="empty">Empty</option>
                            <option value="loaded">Loaded</option>
                          </select>
                        </label>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
                <PendingButton
                  pending={isClosing}
                  pendingLabel="Closing..."
                  idleLabel="Close all movements"
                  type="button"
                  onClick={() => void closeAll()}
                  disabled={isClosing || !canClose}
                  className="min-h-10 w-full rounded-lg bg-[var(--critical)] px-4 py-2 text-sm font-bold text-white sm:w-auto"
                />
              </div>
            </>
          ) : null}

          {result ? (
            <section
              role="status"
              className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2
                  aria-hidden="true"
                  size={18}
                  className="mt-0.5 shrink-0 text-[var(--success)]"
                />
                <div>
                  <p className="text-sm font-bold">
                    {completedCount} completed · {cancelledCount} cancelled ·{' '}
                    {failedCount} failed
                  </p>
                  {result.gpsLocationRefreshPendingCount > 0 ? (
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {result.gpsLocationRefreshPendingCount} truck
                      {result.gpsLocationRefreshPendingCount === 1
                        ? ' is'
                        : 's are'}{' '}
                      waiting for the next GPS location sync.
                    </p>
                  ) : null}
                  {failedCount > 0 ? (
                    <div className="mt-2 flex items-start gap-2 text-xs text-[var(--warning)]">
                      <AlertTriangle
                        aria-hidden="true"
                        size={15}
                        className="mt-0.5 shrink-0"
                      />
                      <p>
                        Review failed movements individually. The shared message
                        was not applied to them.
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
