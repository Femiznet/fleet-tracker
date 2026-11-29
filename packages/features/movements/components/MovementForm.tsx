'use client';

import { useEffect, useState } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { Button } from '@base-ui/react/button';
import { Switch } from '@base-ui/react/switch';
import { createDispatchAction, createPickupAction } from '@/actions/movements';
import { ClearFieldButton } from '@/components/ClearFieldButton';
import {
  emptyDispatchFormDraft,
  useMovementFormDraftHydration,
  useMovementFormDraftStore,
  type DispatchFormDraft,
  type ReturnLocationFilter,
} from '@/stores/movement-form-drafts';

export type MovementType = { value: string; label: string };

export interface MovementFormProps {
  type: MovementType;
  trucks: {
    id: string;
    truckNum: string;
    currentLoc: string;
    isAtPlant: boolean;
    geofenceType: 'plant' | 'customer' | 'service' | 'other' | null;
  }[];
  customers: { id: string; name: string }[];
  skids: { id: string; skidNum: string }[];
}

type MovementField =
  | 'truckId'
  | 'truckQuery'
  | 'customerId'
  | 'customerQuery'
  | 'skidId'
  | 'skidQuery'
  | 'note';
type MovementFieldErrors = Partial<Record<MovementField, string>>;
type MovementToast = { kind: 'success' | 'error'; message: string };
const returnLocationFilters: {
  value: ReturnLocationFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All locations' },
  { value: 'geofences', label: 'All geofences' },
  { value: 'customer', label: 'Customer sites' },
  { value: 'service', label: 'Service sites' },
  { value: 'other-geofences', label: 'Other geofences' },
  { value: 'other-locations', label: 'Other locations (no geofence)' },
];

function matchesReturnLocationFilter(
  truck: MovementFormProps['trucks'][number],
  filter: ReturnLocationFilter,
) {
  switch (filter) {
    case 'all':
      return true;
    case 'geofences':
      return truck.geofenceType !== null;
    case 'customer':
    case 'service':
      return truck.geofenceType === filter;
    case 'other-geofences':
      return truck.geofenceType === 'other';
    case 'other-locations':
      return truck.geofenceType === null;
  }
}

function autocompleteItem(
  option: { id: string; label: string },
  selectedId: string,
) {
  return (
    <Autocomplete.Item
      key={option.id}
      value={option}
      className="relative flex cursor-pointer select-none items-center rounded-md py-2 pl-8 pr-3 text-sm text-[var(--fg)] outline-none transition-all duration-100 hover:bg-[var(--bg)] focus:bg-[var(--bg)] focus:outline-none active:scale-[0.99] data-[active]:bg-[var(--bg)] data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
    >
      <span className="absolute left-3 flex h-3.5 w-3.5 items-center justify-center">
        {selectedId === option.id ? (
          <svg className="h-2.5 w-2.5" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
              clipRule="evenodd"
            />
          </svg>
        ) : null}
      </span>
      {option.label}
    </Autocomplete.Item>
  );
}

function AutocompleteField({
  id,
  label,
  options,
  valueId,
  query,
  onChange,
  onQueryChange,
  placeholder,
  disabled,
  required,
  error,
  emptyMessage,
}: {
  id: string;
  label: string;
  options: { id: string; label: string }[];
  valueId: string;
  query: string;
  onChange: (id: string) => void;
  onQueryChange: (query: string) => void;
  placeholder: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  emptyMessage?: string | null;
}) {
  const selectedOption = options.find((option) => option.id === valueId);

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-sm font-bold text-[var(--brand)]"
      >
        {label}
        {required ? (
          <span className="ml-1 text-[var(--critical)]" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <Autocomplete.Root
        items={options}
        value={query || selectedOption?.label || ''}
        onValueChange={(value, eventDetails) => {
          if (eventDetails.reason === 'item-press') {
            const selected = options.find((option) => option.label === value);
            onChange(selected?.id ?? '');
            onQueryChange('');
            return;
          }

          onQueryChange(value);
          if (valueId) onChange('');
        }}
        itemToStringValue={(option) => option.label}
        disabled={disabled}
      >
        <div className="relative">
          <Autocomplete.Trigger
            className={`flex min-h-11 w-full cursor-text items-center rounded-xl border bg-[var(--input-bg)] px-3 py-1.5 pr-10 text-sm transition-all duration-100 hover:border-[var(--brand)]/60 focus-within:ring-2 focus-within:ring-[var(--ring)] active:scale-[0.995] disabled:pointer-events-none disabled:opacity-50 ${
              error
                ? 'border-[var(--critical)]'
                : 'border-[var(--input-border)]'
            }`}
          >
            <Autocomplete.InputGroup className="w-full">
              <Autocomplete.Input
                id={id}
                aria-label={label}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${id}-error` : undefined}
                className="w-full cursor-text bg-transparent text-[var(--fg)] outline-none placeholder:text-[var(--muted)]"
                placeholder={placeholder}
              />
            </Autocomplete.InputGroup>
          </Autocomplete.Trigger>
          {(query || selectedOption) && (
            <ClearFieldButton
              label={`Clear ${label.toLowerCase()}`}
              stopPropagation
              className="right-1 top-1/2 -translate-y-1/2"
              onClick={() => {
                onQueryChange('');
                onChange('');
              }}
            />
          )}
        </div>
        <Autocomplete.Portal>
          <Autocomplete.Positioner side="bottom" sideOffset={4}>
            <Autocomplete.Popup className="z-50 max-h-56 w-[var(--anchor-width)] overflow-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--fg)] shadow-xl">
              <Autocomplete.List>
                {(option: { id: string; label: string }) =>
                  autocompleteItem(option, valueId)
                }
              </Autocomplete.List>
              {emptyMessage !== null && (
                <Autocomplete.Empty className="px-3 py-2 text-sm text-[var(--muted)]">
                  {emptyMessage ?? `No ${label.toLowerCase()} found.`}
                </Autocomplete.Empty>
              )}
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-[var(--critical)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function comingSoonPanel(movementType: string) {
  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-md sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{movementType}</h2>
        <span className="shrink-0 rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-bold text-[var(--accent)]">
          Coming soon
        </span>
      </div>
    </section>
  );
}

function ReturnToPlantForm({
  trucks,
}: {
  trucks: MovementFormProps['trucks'];
}) {
  const returnForm = useMovementFormDraftStore((state) => state.returnForm);
  const updateReturnForm = useMovementFormDraftStore(
    (state) => state.updateReturnForm,
  );
  const { selectedTruckId, truckQuery, note, locationFilter } = returnForm;
  const [submitting, setSubmitting] = useState(false);
  const [submittedTruckIds, setSubmittedTruckIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<MovementToast | null>(null);

  const eligibleTrucks = trucks.filter((truck) => {
    const location = truck.currentLoc.trim();
    return (
      !truck.isAtPlant &&
      location.length > 0 &&
      location.toUpperCase() !== 'PENDING' &&
      !submittedTruckIds.includes(truck.id)
    );
  });
  const filteredTrucks = eligibleTrucks.filter((truck) =>
    matchesReturnLocationFilter(truck, locationFilter),
  );
  const selectedTruck = eligibleTrucks.find(
    (truck) => truck.id === selectedTruckId,
  );
  const truckOptions = filteredTrucks.map((truck) => ({
    id: truck.id,
    label: `${truck.truckNum} · ${truck.currentLoc}`,
  }));

  useEffect(() => {
    if (!feedback) return;
    const timeout = window.setTimeout(() => setFeedback(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedTruck) {
      setFeedback({ kind: 'error', message: 'Choose a truck to return.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const result = await createPickupAction({
        truckId: selectedTruck.id,
        customerId: null,
        note: note.trim() || null,
      });

      if (!result.success) {
        setFeedback({ kind: 'error', message: result.error.error });
        return;
      }

      setSubmittedTruckIds((previous) => [...previous, selectedTruck.id]);
      updateReturnForm({
        selectedTruckId: '',
        truckQuery: '',
        note: '',
      });
      setFeedback({
        kind: 'success',
        message: 'Return trip started. The truck is heading to the plant.',
      });
    } catch (caught) {
      setFeedback({
        kind: 'error',
        message:
          caught instanceof Error
            ? caught.message
            : 'Could not start the return trip.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--card)] shadow-lg shadow-[color-mix(in_srgb,var(--brand)_7%,transparent)]">
      <div className="border-b border-[var(--border)] bg-[var(--brand-soft)] px-5 py-4 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--brand)]">
          Return trip
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight">
          Return to plant
        </h2>
      </div>

      {eligibleTrucks.length > 0 && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 px-4 py-4 sm:px-5 sm:py-5"
        >
          <div className="relative grid gap-1.5 text-sm font-medium">
            <label htmlFor="returnLocationFilter">Location</label>
            <select
              id="returnLocationFilter"
              value={locationFilter}
              disabled={submitting}
              onChange={(event) => {
                const nextFilter = returnLocationFilters.find(
                  (filter) => filter.value === event.target.value,
                )?.value;
                if (!nextFilter) return;
                updateReturnForm({ locationFilter: nextFilter });
                if (
                  selectedTruckId &&
                  !eligibleTrucks.some(
                    (truck) =>
                      truck.id === selectedTruckId &&
                      matchesReturnLocationFilter(truck, nextFilter),
                  )
                ) {
                  updateReturnForm({
                    selectedTruckId: '',
                    truckQuery: '',
                  });
                }
              }}
              className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm font-normal text-[var(--fg)]"
            >
              {returnLocationFilters.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </select>
            {locationFilter !== 'all' && (
              <ClearFieldButton
                label="Clear location filter"
                className="right-1 top-[1.875rem]"
                disabled={submitting}
                onClick={() => updateReturnForm({ locationFilter: 'all' })}
              />
            )}
          </div>

          <AutocompleteField
            id="returnTruckId"
            label="Truck"
            options={truckOptions}
            valueId={selectedTruckId}
            query={truckQuery}
            onChange={(id) => {
              updateReturnForm({ selectedTruckId: id });
              setFeedback(null);
            }}
            onQueryChange={(query) => updateReturnForm({ truckQuery: query })}
            placeholder="Choose a truck"
            emptyMessage={null}
            required
            disabled={submitting}
          />

          {selectedTruck && (
            <div className="grid gap-3 rounded-2xl border border-[var(--brand)]/20 bg-[var(--brand-soft)] p-4 text-sm sm:grid-cols-[1fr_auto_1fr] sm:items-center">
              <p>
                <span className="block text-xs font-medium text-[var(--muted)]">
                  Starting from
                </span>
                <span className="font-medium">{selectedTruck.currentLoc}</span>
              </p>
              <span aria-hidden="true" className="text-[var(--muted)] sm:px-2">
                →
              </span>
              <p>
                <span className="block text-xs font-medium text-[var(--muted)]">
                  Returning to
                </span>
                <span className="font-medium">GASTECH PLANT</span>
              </p>
            </div>
          )}

          <div className="grid gap-1.5 text-sm font-medium">
            <label htmlFor="return-note">
              Note{' '}
              <span className="text-xs font-normal text-[var(--muted)]">
                (optional)
              </span>
            </label>
            <div className="relative">
              <textarea
                id="return-note"
                value={note}
                onChange={(event) =>
                  updateReturnForm({ note: event.target.value })
                }
                disabled={submitting}
                rows={3}
                placeholder="Add a note (optional)"
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 pr-10 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)]"
              />
              {note && (
                <ClearFieldButton
                  label="Clear note"
                  className="right-1 top-1"
                  disabled={submitting}
                  onClick={() => updateReturnForm({ note: '' })}
                />
              )}
            </div>
          </div>

          <Button
            type="submit"
            disabled={submitting || !selectedTruckId}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-medium text-[var(--brand-foreground)] transition-all hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Starting return…' : 'Start return trip'}
          </Button>
        </form>
      )}

      {feedback && (
        <p
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`mx-4 mb-4 rounded-lg border px-3 py-2 text-sm sm:mx-5 ${
            feedback.kind === 'error'
              ? 'border-[var(--critical)] text-[var(--critical)]'
              : 'border-[var(--success)] text-[var(--success)]'
          }`}
        >
          {feedback.message}
        </p>
      )}
    </section>
  );
}

export function MovementForm({
  type,
  trucks,
  customers,
  skids,
}: MovementFormProps) {
  const hasHydrated = useMovementFormDraftHydration();
  const form = useMovementFormDraftStore((state) => state.dispatchForm);
  const updateDispatchForm = useMovementFormDraftStore(
    (state) => state.updateDispatchForm,
  );
  const hydrationError = useMovementFormDraftStore(
    (state) => state.hydrationError,
  );
  const [fieldErrors, setFieldErrors] = useState<MovementFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<MovementToast | null>(null);

  const isDispatch = type.value === 'dispatch';

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  if (!hasHydrated) {
    return (
      <section
        aria-live="polite"
        className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm text-[var(--muted)] shadow-sm"
      >
        Restoring saved form values…
      </section>
    );
  }

  if (type.value === 'pickup') {
    return (
      <>
        {hydrationError && (
          <p role="alert" className="mb-3 text-sm text-[var(--critical)]">
            {hydrationError}
          </p>
        )}
        <ReturnToPlantForm trucks={trucks} />
      </>
    );
  }
  if (!isDispatch) {
    return comingSoonPanel(type.label);
  }

  const eligibleTrucks = form.trackingLive
    ? trucks.filter((truck) => truck.isAtPlant)
    : trucks;
  const truckOptions = eligibleTrucks.map((t) => ({
    id: t.id,
    label: t.truckNum,
  }));
  const customerOptions = customers.map((c) => ({ id: c.id, label: c.name }));
  const skidOptions = skids.map((s) => ({ id: s.id, label: s.skidNum }));

  function updateForm(
    updater: (previous: DispatchFormDraft) => DispatchFormDraft,
  ) {
    updateDispatchForm(updater);
  }

  function updateField(field: MovementField, value: string) {
    updateForm((previous) => ({ ...previous, [field]: value }));
    setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  function showToast(kind: MovementToast['kind'], message: string) {
    setToast({ kind, message });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const errors: MovementFieldErrors = {};
    if (!truckOptions.some((truck) => truck.id === form.truckId)) {
      errors.truckId = form.trackingLive
        ? 'For live tracking, choose a truck at the plant.'
        : 'Choose a truck.';
    }
    if (!form.customerId) errors.customerId = 'Choose a customer.';
    if (!form.skidId) errors.skidId = 'Choose a skid to send out.';

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const fieldOrder: MovementField[] = ['truckId', 'customerId', 'skidId'];
      const firstInvalidField = fieldOrder.find((field) => errors[field]);
      if (firstInvalidField) {
        window.requestAnimationFrame(() => {
          const element = document.getElementById(firstInvalidField);
          element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          element?.focus({ preventScroll: true });
        });
      }
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await createDispatchAction({
        truckId: form.truckId,
        customerId: form.customerId,
        skidIdOut: form.skidId,
        note: form.note || null,
        trackingMode: form.trackingLive ? 'live' : 'manual',
      });
      if (result.success) {
        updateDispatchForm(() => emptyDispatchFormDraft);
        showToast('success', 'Dispatch created.');
      } else {
        showToast('error', result.error?.error ?? 'Could not create dispatch.');
      }
    } catch {
      showToast('error', 'Could not create movement. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--card)] shadow-lg shadow-[color-mix(in_srgb,var(--brand)_7%,transparent)]">
      <div className="border-b border-[var(--border)] bg-[var(--brand-soft)] px-5 py-4 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--brand)]">
          Dispatch
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight">
          Dispatch details
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Choose a truck, customer, and skid. Then choose live or manual
          tracking.
        </p>
      </div>
      {hydrationError && (
        <p role="alert" className="px-4 pt-3 text-sm text-[var(--critical)]">
          {hydrationError}
        </p>
      )}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 px-4 py-4 sm:px-5 sm:py-5"
      >
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <AutocompleteField
            id="truckId"
            label="Truck"
            options={truckOptions}
            valueId={form.truckId}
            onChange={(id) => updateField('truckId', id)}
            query={form.truckQuery}
            onQueryChange={(query) => updateField('truckQuery', query)}
            placeholder="Choose truck"
            emptyMessage="No trucks found."
            required
            error={fieldErrors.truckId}
          />
          <AutocompleteField
            id="customerId"
            label="Customer"
            options={customerOptions}
            valueId={form.customerId}
            onChange={(id) => updateField('customerId', id)}
            query={form.customerQuery}
            onQueryChange={(query) => updateField('customerQuery', query)}
            placeholder="Choose customer"
            required
            error={fieldErrors.customerId}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <AutocompleteField
            id="skidId"
            label="Skid out"
            options={skidOptions}
            valueId={form.skidId}
            onChange={(id) => updateField('skidId', id)}
            query={form.skidQuery}
            onQueryChange={(query) => updateField('skidQuery', query)}
            placeholder="Choose skid out"
            emptyMessage="No skids found."
            required
            error={fieldErrors.skidId}
          />
          <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
            <div>
              <p className="text-sm font-medium">Tracking</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                {form.trackingLive ? 'Live tracking' : 'Manual tracking'}
              </p>
            </div>
            <Switch.Root
              checked={form.trackingLive}
              onCheckedChange={(checked) =>
                updateForm((previous) => ({
                  ...previous,
                  trackingLive: checked,
                  truckId:
                    checked &&
                    !trucks.some(
                      (truck) =>
                        truck.id === previous.truckId && truck.isAtPlant,
                    )
                      ? ''
                      : previous.truckId,
                }))
              }
              aria-label="Live tracking"
              className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-[var(--border)] transition-all duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 active:scale-95 data-[checked]:bg-[var(--brand)]"
            >
              <Switch.Thumb className="pointer-events-none block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[checked]:translate-x-[1.375rem]" />
            </Switch.Root>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="note" className="block text-sm font-medium">
            Note
          </label>
          <div className="relative">
            <textarea
              aria-label="Note"
              id="note"
              aria-invalid={Boolean(fieldErrors.note)}
              aria-describedby={fieldErrors.note ? 'note-error' : undefined}
              className={`min-h-24 w-full cursor-text resize-y rounded-xl border bg-[var(--input-bg)] px-3 py-2 pr-10 text-sm text-[var(--fg)] placeholder:text-[var(--muted)] transition-transform duration-100 focus:outline-none focus:ring-2 focus:ring-[var(--ring)] active:scale-[0.995] ${
                fieldErrors.note
                  ? 'border-[var(--critical)]'
                  : 'border-[var(--input-border)]'
              }`}
              value={form.note}
              onChange={(e) => updateField('note', e.target.value)}
              placeholder="Add a note (optional)"
            />
            {form.note && (
              <ClearFieldButton
                label="Clear note"
                className="right-1 top-1"
                onClick={() => updateField('note', '')}
              />
            )}
          </div>
          {fieldErrors.note ? (
            <p id="note-error" className="text-sm text-[var(--critical)]">
              {fieldErrors.note}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end border-t border-[var(--border)] pt-3">
          <Button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-[var(--brand-foreground)] transition-all duration-100 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 active:scale-[0.98] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? 'Creating movement…'
              : `Create ${type.label.toLowerCase()}`}
          </Button>
        </div>
      </form>
      {toast ? (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
          className={`fixed bottom-4 right-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm items-start gap-3 rounded-xl border bg-[var(--card)] p-4 text-sm text-[var(--fg)] shadow-lg ${
            toast.kind === 'error'
              ? 'border-[var(--critical)]'
              : 'border-[var(--success)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
              toast.kind === 'error'
                ? 'bg-[var(--critical)]'
                : 'bg-[var(--success)]'
            }`}
          >
            {toast.kind === 'error' ? '!' : '✓'}
          </span>
          <p className="flex-1">{toast.message}</p>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="cursor-pointer rounded px-1 text-[var(--muted)] transition-opacity hover:opacity-70"
          >
            ×
          </button>
        </div>
      ) : null}
    </section>
  );
}
