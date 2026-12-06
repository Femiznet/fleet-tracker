'use client';

import { useState, useTransition } from 'react';
import { Check, ChevronRight, RotateCcw, Search, X, Zap } from 'lucide-react';
import type { WhatsAppDispatchMode } from '@fleet/database/schema';
import {
  setAllCustomersDispatchModeAction,
  updateCustomerAction,
} from '@/actions/customers';

type CustomerSetting = {
  id: string;
  name: string;
  geofenceName: string | null;
  isActive: boolean;
  whatsappDispatchMode: WhatsAppDispatchMode;
};

type BulkMode = WhatsAppDispatchMode | null;
type BulkMessage = { kind: 'success' | 'error'; text: string };

export function CustomerDispatchSettings({
  customers: initialCustomers,
  canSetAutomatic,
}: {
  customers: CustomerSetting[];
  canSetAutomatic: boolean;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null,
  );
  const [pendingBulkMode, setPendingBulkMode] = useState<BulkMode>(null);
  const [bulkMessage, setBulkMessage] = useState<BulkMessage | null>(null);
  const [isBulkPending, startBulkTransition] = useTransition();
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredCustomers = customers.filter((customer) =>
    `${customer.name} ${customer.geofenceName ?? ''}`
      .toLocaleLowerCase()
      .includes(normalizedSearch),
  );
  const automaticCount = customers.filter(
    (customer) => customer.whatsappDispatchMode === 'automatic',
  ).length;
  const manualCount = customers.length - automaticCount;
  const selectedCustomer = customers.find(
    (customer) => customer.id === selectedCustomerId,
  );

  function applyBulkMode() {
    if (!pendingBulkMode) return;

    const mode = pendingBulkMode;
    setBulkMessage(null);
    startBulkTransition(async () => {
      const result = await setAllCustomersDispatchModeAction(mode);
      if (!result.success) {
        setBulkMessage({ kind: 'error', text: result.error.error });
        return;
      }

      setCustomers((current) =>
        current.map((customer) => ({
          ...customer,
          whatsappDispatchMode: result.data.mode,
        })),
      );
      setSelectedCustomerId(null);
      setPendingBulkMode(null);
      setBulkMessage({
        kind: 'success',
        text: `${result.data.updatedCount} customer${result.data.updatedCount === 1 ? '' : 's'} set to ${
          mode === 'automatic' ? 'automatic dispatch' : 'manual review'
        }.`,
      });
    });
  }

  function updateCustomerMode(customerId: string, mode: WhatsAppDispatchMode) {
    setCustomers((current) =>
      current.map((customer) =>
        customer.id === customerId
          ? { ...customer, whatsappDispatchMode: mode }
          : customer,
      ),
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <section className="order-2 min-w-0 rounded-2xl border border-[var(--brand)]/25 bg-[var(--brand-soft)] p-4 text-sm sm:order-1">
        <h2 className="font-bold">Automatic dispatch rules</h2>
        <p className="mt-1 text-[var(--muted)]">
          Only messages parsed without warnings or errors are auto-created.
          Truck and skid numbers must also match registered assets; anything
          needing review stays in the message review queue.
        </p>
        {!canSetAutomatic ? (
          <p className="mt-2 font-semibold text-[var(--muted)]">
            Enabling automatic dispatch is restricted to administrators.
          </p>
        ) : null}
      </section>

      <section className="order-3 min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:order-2 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold">Dispatch mode controls</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {customers.length} customers · {automaticCount} automatic ·{' '}
              {manualCount} manual
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:flex">
            <button
              type="button"
              onClick={() => {
                setBulkMessage(null);
                setPendingBulkMode('automatic');
              }}
              disabled={
                isBulkPending ||
                !canSetAutomatic ||
                automaticCount === customers.length
              }
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Zap aria-hidden="true" size={16} />
              Make all automatic
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkMessage(null);
                setPendingBulkMode('manual');
              }}
              disabled={isBulkPending || manualCount === customers.length}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 text-sm font-bold text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw aria-hidden="true" size={16} />
              Reset all to manual
            </button>
          </div>
        </div>

        {bulkMessage ? (
          <p
            aria-live="polite"
            className={`mt-3 text-sm ${bulkMessage.kind === 'error' ? 'text-[var(--critical)]' : 'text-[var(--success)]'}`}
          >
            {bulkMessage.text}
          </p>
        ) : null}
        {!canSetAutomatic ? (
          <p className="mt-2 text-xs text-[var(--muted)]">
            Only administrators can enable automatic dispatch.
          </p>
        ) : null}
      </section>

      <section className="order-1 min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:order-3 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Find a customer</h2>
            <p className="mt-1 hidden text-sm text-[var(--muted)] sm:block">
              Search by customer or geofence, then open a customer to change its
              mode.
            </p>
          </div>
          <p
            aria-live="polite"
            className="text-xs font-semibold text-[var(--muted)]"
          >
            {filteredCustomers.length} of {customers.length} shown
          </p>
        </div>

        <label htmlFor="customer-dispatch-search" className="sr-only">
          Search customers
        </label>
        <div className="relative mt-4">
          <Search
            aria-hidden="true"
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            id="customer-dispatch-search"
            type="search"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search customer or geofence"
            className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2 pl-10 pr-11 text-sm text-[var(--fg)] placeholder:text-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          />
          {search ? (
            <button
              type="button"
              aria-label="Clear customer search"
              onClick={() => setSearch('')}
              className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]"
            >
              <X aria-hidden="true" size={16} />
            </button>
          ) : null}
        </div>

        {filteredCustomers.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--border)] p-5 text-center text-sm text-[var(--muted)]">
            No customers match “{search}”.
          </p>
        ) : (
          <ul className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:max-h-[55dvh] sm:grid-cols-2 sm:overflow-y-auto">
            {filteredCustomers.map((customer) => (
              <li key={customer.id}>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(customer.id)}
                  className="grid min-h-16 w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-3 text-left transition hover:border-[var(--brand)]/50 hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">
                      {customer.name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                      {customer.geofenceName || 'No geofence'}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold ${
                      customer.whatsappDispatchMode === 'automatic'
                        ? 'border-[var(--success)]/40 text-[var(--success)]'
                        : 'border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    {customer.whatsappDispatchMode === 'automatic'
                      ? 'Automatic'
                      : 'Manual'}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    size={17}
                    className="shrink-0 text-[var(--muted)]"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selectedCustomer ? (
        <CustomerDispatchModeDialog
          customer={selectedCustomer}
          canSetAutomatic={canSetAutomatic}
          onClose={() => setSelectedCustomerId(null)}
          onSaved={(mode) => updateCustomerMode(selectedCustomer.id, mode)}
        />
      ) : null}

      {pendingBulkMode ? (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isBulkPending) {
              setPendingBulkMode(null);
            }
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="bulk-mode-title"
            aria-describedby="bulk-mode-description"
            className="w-full max-w-lg rounded-t-3xl border border-[var(--border)] bg-[var(--card)] p-5 text-[var(--fg)] shadow-2xl sm:rounded-2xl"
          >
            <h2 id="bulk-mode-title" className="text-lg font-bold">
              {pendingBulkMode === 'automatic'
                ? 'Make all customers automatic?'
                : 'Reset all customers to manual?'}
            </h2>
            <p
              id="bulk-mode-description"
              className="mt-2 text-sm leading-6 text-[var(--muted)]"
            >
              This changes the dispatch mode for all {customers.length}{' '}
              customers, including inactive customers.
              {pendingBulkMode === 'automatic'
                ? ' Clean messages with matching truck and skid assets can create dispatches without manual approval.'
                : ' New messages will stay in the manual review flow.'}
            </p>
            {bulkMessage?.kind === 'error' ? (
              <p role="alert" className="mt-3 text-sm text-[var(--critical)]">
                {bulkMessage.text}
              </p>
            ) : null}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPendingBulkMode(null)}
                disabled={isBulkPending}
                className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-bold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyBulkMode}
                disabled={isBulkPending}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:opacity-50"
              >
                {isBulkPending ? 'Updating…' : 'Confirm'}
                {!isBulkPending && pendingBulkMode === 'automatic' ? (
                  <Check aria-hidden="true" size={16} />
                ) : null}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function CustomerDispatchModeDialog({
  customer,
  canSetAutomatic,
  onClose,
  onSaved,
}: {
  customer: CustomerSetting;
  canSetAutomatic: boolean;
  onClose: () => void;
  onSaved: (mode: WhatsAppDispatchMode) => void;
}) {
  const [mode, setMode] = useState(customer.whatsappDispatchMode);
  const [savedMode, setSavedMode] = useState(customer.whatsappDispatchMode);
  const [message, setMessage] = useState('');
  const [isPending, startTransition] = useTransition();

  function saveMode() {
    setMessage('');
    startTransition(async () => {
      const result = await updateCustomerAction(customer.id, {
        whatsappDispatchMode: mode,
      });

      if (!result.success) {
        setMessage(result.error.error);
        return;
      }

      setMode(result.data.whatsappDispatchMode);
      setSavedMode(result.data.whatsappDispatchMode);
      onSaved(result.data.whatsappDispatchMode);
      setMessage('Dispatch mode saved.');
    });
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPending) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !isPending) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-dispatch-dialog-title"
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-[var(--card)] p-5 text-[var(--fg)] shadow-2xl sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="customer-dispatch-dialog-title"
              className="break-words text-xl font-bold"
            >
              {customer.name}
            </h2>
            <p className="mt-1 break-words text-sm text-[var(--muted)]">
              Geofence: {customer.geofenceName || 'Not configured'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close customer settings"
            onClick={onClose}
            disabled={isPending}
            className="grid size-10 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)] disabled:opacity-50"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        <div className="mt-5">
          <label
            htmlFor={`dispatch-mode-${customer.id}`}
            className="text-sm font-bold"
          >
            WhatsApp dispatch mode
          </label>
          <select
            id={`dispatch-mode-${customer.id}`}
            value={mode}
            onChange={(event) =>
              setMode(
                event.target.value === 'automatic' ? 'automatic' : 'manual',
              )
            }
            disabled={isPending}
            className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60"
          >
            <option value="manual">Manual review</option>
            <option value="automatic" disabled={!canSetAutomatic}>
              Automatic dispatch
            </option>
          </select>
          {mode === 'automatic' ? (
            <p className="mt-2 rounded-xl bg-[var(--brand-soft)] p-3 text-sm leading-5 text-[var(--muted)]">
              A dispatch is created automatically only when the truck, skid, and
              customer geofence match database records. Other fields such as
              driver name, date, and time do not block dispatch.
            </p>
          ) : null}
        </div>

        {message ? (
          <p
            role={message === 'Dispatch mode saved.' ? 'status' : 'alert'}
            className={`mt-3 break-words text-sm ${
              message === 'Dispatch mode saved.'
                ? 'text-[var(--success)]'
                : 'text-[var(--critical)]'
            }`}
          >
            {message}
          </p>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-bold disabled:opacity-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={saveMode}
            disabled={isPending || mode === savedMode}
            className="min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? 'Saving…' : 'Save mode'}
          </button>
        </div>
      </section>
    </div>
  );
}
