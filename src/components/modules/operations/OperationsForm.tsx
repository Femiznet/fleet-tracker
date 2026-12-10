'use client';

import {
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Printer,
  Save,
  Search,
  X,
} from 'lucide-react';
import { showToast } from '@/lib/toasts';
import type {
  OperationsActionResult,
  OperationsOptions,
  OperationsReceipt,
} from '@/lib/cng-operations/ui-types';
import { PendingButton } from '@/components/ui/pending-button';

type OperationsFormProps = {
  options?: OperationsOptions;
  pendingWaybills?: OperationsReceipt[];
  optionsError?: string | null;
  createAction?: (input: unknown) => Promise<OperationsActionResult>;
};

type OperationsDraft = {
  skidNumber: string;
  dispenserNumber: string;
  residualPressure: string;
  initialKg: string;
  finalKg: string;
  startTime: string;
  stopTime: string;
};

const operationsDraftStorageKey = 'fleet-tracker:operations-draft';
const operationsDraftChangedEvent = 'fleet-tracker:operations-draft-changed';
const initialOperationsDraft: OperationsDraft = {
  skidNumber: '',
  dispenserNumber: '',
  residualPressure: '',
  initialKg: '',
  finalKg: '',
  startTime: '',
  stopTime: '',
};

let inMemoryOperationsDraft: string | null = null;

function subscribeToOperationsDraft(onChange: () => void) {
  window.addEventListener(operationsDraftChangedEvent, onChange);
  return () => window.removeEventListener(operationsDraftChangedEvent, onChange);
}

function getOperationsDraftSnapshot() {
  if (typeof window === 'undefined') return null;
  try {
    const storedDraft = sessionStorage.getItem(operationsDraftStorageKey);
    if (storedDraft) inMemoryOperationsDraft = storedDraft;
    return storedDraft ?? inMemoryOperationsDraft;
  } catch {
    return inMemoryOperationsDraft;
  }
}

function getServerOperationsDraftSnapshot() {
  return null;
}

function saveOperationsDraft(draft: OperationsDraft) {
  inMemoryOperationsDraft = JSON.stringify(draft);
  try {
    sessionStorage.setItem(operationsDraftStorageKey, inMemoryOperationsDraft);
  } catch {
    inMemoryOperationsDraft = JSON.stringify(draft);
  }
  window.dispatchEvent(new Event(operationsDraftChangedEvent));
}

function subscribeToHydration() {
  return () => {};
}

function getClientHydrationSnapshot() {
  return true;
}

function getServerHydrationSnapshot() {
  return false;
}

function restoreOperationsDraft(storedDraft: string | null): OperationsDraft {
  if (!storedDraft) return initialOperationsDraft;
  try {
    const parsed: unknown = JSON.parse(storedDraft);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return initialOperationsDraft;
    }

    const record = parsed as Record<string, unknown>;
    return {
      skidNumber:
        typeof record.skidNumber === 'string' ? record.skidNumber : '',
      dispenserNumber:
        typeof record.dispenserNumber === 'string'
          ? record.dispenserNumber
          : '',
      residualPressure:
        typeof record.residualPressure === 'string'
          ? record.residualPressure
          : '',
      initialKg: typeof record.initialKg === 'string' ? record.initialKg : '',
      finalKg: typeof record.finalKg === 'string' ? record.finalKg : '',
      startTime: typeof record.startTime === 'string' ? record.startTime : '',
      stopTime: typeof record.stopTime === 'string' ? record.stopTime : '',
    };
  } catch {
    return initialOperationsDraft;
  }
}

type SearchableAssetOption = { value: string; label: string };
const pendingWaybillsPerPage = 5;

type SearchableAssetSelectProps = {
  id?: string;
  label?: string;
  name?: string;
  options?: SearchableAssetOption[];
  placeholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  selectedValue?: string;
  onSelectedValueChange?: (value: string) => void;
};

function SearchableAssetSelect({
  id = 'searchable-asset',
  label = 'Asset',
  name = 'asset',
  options = [],
  placeholder = 'Search assets',
  emptyMessage = 'No matching assets found.',
  disabled = false,
  selectedValue = '',
  onSelectedValueChange,
}: SearchableAssetSelectProps = {}) {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const selectedOption = options.find(
    (option) => option.value === selectedValue,
  );

  return (
    <div className="grid gap-1.5 text-sm font-semibold">
      <label htmlFor={id}>{label}</label>
      <Autocomplete.Root
        items={options}
        open={isOpen && query.trim().length > 0}
        value={isSearching ? query : (selectedOption?.label ?? '')}
        onValueChange={(nextValue, eventDetails) => {
          if (eventDetails.reason === 'item-press') {
            const selected = options.find(
              (option) => option.label === nextValue,
            );
            if (selected) onSelectedValueChange?.(selected.value);
            setQuery('');
            setIsSearching(false);
            setIsOpen(false);
            return;
          }

          setQuery(nextValue);
          setIsSearching(true);
          setIsOpen(nextValue.trim().length > 0);
          onSelectedValueChange?.('');
        }}
        itemToStringValue={(option) => option.label}
        disabled={disabled}
      >
        <div className="relative">
          <Autocomplete.Trigger className="flex min-h-11 w-full cursor-text items-center rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 pr-10 text-sm font-normal text-[var(--fg)] outline-none transition-colors hover:border-[var(--brand)]/60 focus-within:ring-2 focus-within:ring-[var(--ring)] disabled:pointer-events-none disabled:opacity-50">
            <Autocomplete.InputGroup className="w-full">
              <Autocomplete.Input
                id={id}
                aria-label={label}
                placeholder={placeholder}
                className="w-full bg-transparent outline-none placeholder:text-[var(--muted)]"
                onFocus={() => {
                  setIsOpen(false);
                }}
                onBlur={() => {
                  setIsOpen(false);
                  if (selectedOption) {
                    setQuery('');
                    setIsSearching(false);
                  }
                }}
              />
            </Autocomplete.InputGroup>
          </Autocomplete.Trigger>
          <ChevronDown
            aria-hidden="true"
            size={16}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          />
        </div>
        <Autocomplete.Portal>
          <Autocomplete.Positioner side="bottom" sideOffset={4}>
            <Autocomplete.Popup className="z-50 max-h-56 w-[var(--anchor-width)] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--fg)] shadow-xl">
              <Autocomplete.List>
                {(option: SearchableAssetOption) => (
                  <Autocomplete.Item
                    key={option.value}
                    value={option}
                    className="relative flex min-h-10 cursor-pointer select-none items-center rounded-md py-2 pl-8 pr-3 text-sm font-normal outline-none hover:bg-[var(--bg)] focus:bg-[var(--bg)] data-[active]:bg-[var(--bg)]"
                  >
                    <span className="absolute left-3 flex h-3.5 w-3.5 items-center justify-center">
                      {option.value === selectedValue ? (
                        <Check aria-hidden="true" size={13} />
                      ) : null}
                    </span>
                    {option.label}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
              {query.trim() ? (
                <Autocomplete.Empty className="px-3 py-2 text-sm font-normal text-[var(--muted)]">
                  {emptyMessage}
                </Autocomplete.Empty>
              ) : null}
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <input type="hidden" name={name} value={selectedValue} />
    </div>
  );
}

function printableDate(value: string | null) {
  if (!value) return '';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
    .format(date)
    .replaceAll('/', '-');
}

function printableTime(value: string | null) {
  if (!value) return '';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function printableQuantity(value: string | null) {
  if (value === null) return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  return new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(number);
}

function durationLabel(start: string | null, stop: string | null) {
  if (!start || !stop) return '';
  const minutes = Math.max(
    0,
    Math.round((new Date(stop).getTime() - new Date(start).getTime()) / 60000),
  );
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function WaybillCell({
  label,
  value = '',
  className = '',
}: {
  label: string;
  value?: string | null;
  className?: string;
}) {
  return (
    <div className={`flex min-h-9 flex-col border border-black/60 ${className}`}>
      <span className="bg-black/10 px-1.5 py-0.5 text-[8px] font-bold uppercase leading-tight">
        {label}
      </span>
      <span className="min-h-5 px-1.5 py-1 text-[11px] font-medium leading-tight">
        {value ?? ''}
      </span>
    </div>
  );
}

function OperationsPrintout({ receipt }: { receipt: OperationsReceipt }) {
  return (
    <section className="mt-6 rounded-lg border border-[var(--border)] bg-[var(--card)] p-5 text-black shadow-sm print:mx-auto print:mt-0 print:w-[190mm] print:min-h-[277mm] print:[page:waybill] print:break-inside-avoid print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none">
      <div className="grid grid-cols-[1fr_auto] items-start gap-3 border-b-2 border-black pb-2">
        <div className="flex items-center gap-2">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border-[3px] border-black text-2xl font-black leading-none">
            G
          </span>
          <div>
            <p className="text-sm font-black leading-tight">
              GAS TECH <span className="font-semibold">INTERNATIONAL LIMITED</span>
            </p>
            <p className="text-[8px] leading-tight text-black/70">
              CNG WAYBILL · OPERATIONS COPY
            </p>
          </div>
        </div>
        <div className="w-28 border-2 border-black text-center">
          <p className="bg-black px-2 py-1 text-[10px] font-bold uppercase text-white">
            Waybill
          </p>
          <p className="border-b border-black px-2 py-0.5 text-[9px] font-bold uppercase">
            Number
          </p>
          <p className="min-h-6 px-2 py-1 text-xs font-bold">
            {receipt.waybillNumber ?? ''}
          </p>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-[1fr_1fr_1.2fr] gap-1">
        <div className="col-span-2 grid grid-cols-2 gap-1">
          <WaybillCell
            label="Ship to"
            value={receipt.shipTo}
            className="min-h-[25mm]"
          />
          <WaybillCell
            label="Location"
            value={receipt.location}
            className="min-h-[25mm]"
          />
        </div>
        <div className="grid gap-1">
          {[
            { label: 'Order date', value: printableDate(receipt.orderDate) },
            { label: 'Loading station', value: receipt.loadingStation ?? '' },
            { label: 'Skid serial number', value: receipt.skidNumber },
          ].map((field) => (
            <div
              key={field.label}
              className="grid min-h-[8mm] grid-cols-[76px_1fr] items-center gap-1"
            >
              <span className="text-[8px] font-semibold leading-tight">
                {field.label}
              </span>
              <span className="min-h-6 border border-black/60 px-1.5 py-1 text-[11px] font-medium leading-tight">
                {field.value}
              </span>
            </div>
          ))}
        </div>
        <div className="col-span-3 flex items-center justify-end print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold transition-colors hover:bg-[var(--bg)]"
          >
            <Printer aria-hidden="true" size={16} />
            Print waybill
          </button>
        </div>
      </div>

      <table className="mt-3 w-full table-fixed border-collapse text-center">
        <thead>
          <tr className="bg-black/10 text-[9px] font-bold uppercase">
            <th className="w-[8%] border border-black/70 px-1 py-1">Items</th>
            <th className="w-[39%] border border-black/70 px-1 py-1 text-left">
              Description
            </th>
            <th className="w-[19%] border border-black/70 px-1 py-1">SCM</th>
            <th className="w-[18%] border border-black/70 px-1 py-1">
              Pressure
            </th>
            <th className="w-[16%] border border-black/70 px-1 py-1">
              Temperature
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="h-24 text-xs">
            <td className="border border-black/70">1</td>
            <td className="border border-black/70 px-2 text-left text-2xl font-semibold">
              C.N.G
            </td>
            <td className="border border-black/70 text-sm">
              {printableQuantity(receipt.scmFilled)}
            </td>
            <td className="border border-black/70 text-sm">
              {printableQuantity(receipt.dischargePressure)} bar
            </td>
            <td className="border border-black/70 text-sm">
              {printableQuantity(receipt.temperatureC)}°
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-2 grid grid-cols-1 gap-1">
        <div className="flex flex-col border border-black/60">
          <span className="bg-black/10 px-1.5 py-0.5 text-[8px] font-bold uppercase leading-tight">
            Package(s) in words
          </span>
          <div className="grid min-h-12 grid-cols-3 text-center text-lg font-bold uppercase print:min-h-[15mm] print:text-base">
            <span className="grid place-items-center px-2">Compressed</span>
            <span className="grid place-items-center px-2">Natural</span>
            <span className="grid place-items-center px-2">Gas</span>
          </div>
        </div>
        <div className="grid grid-cols-[1fr_1fr]">
          <WaybillCell label="Remark" value={receipt.remark} />
          <div className="flex min-h-9 items-center border border-black/60 px-1.5 text-[8px] leading-tight">
            Pressure change is subject to change in temperature
          </div>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-4">
        <WaybillCell label="Prepared by" value={receipt.preparedByName} />
        <WaybillCell label="Name" />
        <WaybillCell label="Signature" />
        <WaybillCell label="Time credited" value={printableTime(receipt.timeCredited)} />
        <WaybillCell label="Driver's name" />
        <WaybillCell label="Lorry number" />
        <WaybillCell label="Signature" />
        <WaybillCell label="Departure time" />
        <div className="col-span-4 border-x border-t border-black/60">
          <span className="block px-1.5 pt-1 text-[8px] font-bold uppercase leading-tight">
            Authorizing signature
          </span>
          <div className="min-h-[10mm] border-b border-black/60" />
        </div>
        <div className="col-span-4 grid grid-cols-3">
          <WaybillCell label="Goods received by" />
          <WaybillCell label="Received date/time" />
          <WaybillCell label="Signature" />
        </div>
      </div>

      <div className="mt-2">
        <WaybillCell label="Remark" />
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <WaybillCell
          label="Residual pressure"
          value={`${printableQuantity(receipt.residualPressure)} bar`}
        />
        <WaybillCell label="Dispenser no." value={receipt.dispenserNumber} />
      </div>
      <WaybillCell label="Motormate" className="mt-1" />

      <table className="mt-1 w-full table-fixed border-collapse text-center">
        <thead>
          <tr className="bg-black/10 text-[8px] font-bold uppercase">
            <th className="w-[22%] border border-black/70 px-1 py-1">Department</th>
            <th className="w-[19%] border border-black/70 px-1 py-1">Name on duty</th>
            <th className="w-[13%] border border-black/70 px-1 py-1">Date</th>
            <th className="w-[12%] border border-black/70 px-1 py-1">Time</th>
            <th className="w-[20%] border border-black/70 px-1 py-1">Signature</th>
            <th className="w-[14%] border border-black/70 px-1 py-1">Total time</th>
          </tr>
        </thead>
        <tbody className="text-[8px]">
          {[
            {
              department: 'Skid loading time',
              date: printableDate(receipt.startTime),
              time: printableTime(receipt.startTime),
              totalTime: durationLabel(receipt.startTime, receipt.stopTime),
            },
            {
              department: 'Operation to log',
              date: printableDate(receipt.createdAt),
              time: printableTime(receipt.createdAt),
            },
            { department: 'Logistics to ERP' },
            { department: 'ERP to logistics' },
            { department: 'Gate out time' },
          ].map((row) => (
            <tr key={row.department} className="h-6">
              <td className="border border-black/70 px-1 text-left font-semibold uppercase">
                {row.department}
              </td>
              <td className="border border-black/70" />
              <td className="border border-black/70 px-0.5">{row.date}</td>
              <td className="border border-black/70 px-0.5">{row.time}</td>
              <td className="border border-black/70" />
              <td className="border border-black/70 px-0.5">{row.totalTime}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-2 text-[8px] text-black/60 print:hidden">
        Record reference: {receipt.waybillId} · Filling reference: {receipt.fillingId}
      </p>
    </section>
  );
}

export function OperationsForm({
  options = { skids: [], dispensers: [] },
  pendingWaybills: initialPendingWaybills = [],
  optionsError = null,
  createAction,
}: OperationsFormProps = {}) {
  const [error, setError] = useState<string | null>(null);
  const [pendingWaybills, setPendingWaybills] = useState(
    initialPendingWaybills,
  );
  const [pendingSearch, setPendingSearch] = useState('');
  const [pendingPage, setPendingPage] = useState(1);
  const [previewSelection, setPreviewSelection] = useState<string[] | null>(null);
  const [printSelection, setPrintSelection] = useState<string[] | null>(null);
  const [isPending, startTransition] = useTransition();
  const storedDraft = useSyncExternalStore(
    subscribeToOperationsDraft,
    getOperationsDraftSnapshot,
    getServerOperationsDraftSnapshot,
  );
  const draft = restoreOperationsDraft(storedDraft);
  const hasDraftHydrated = useSyncExternalStore(
    subscribeToHydration,
    getClientHydrationSnapshot,
    getServerHydrationSnapshot,
  );
  const hasSkidOptions = options.skids.length > 0;
  const hasDispenserOptions = options.dispensers.length > 0;
  const hasOptions = hasSkidOptions && hasDispenserOptions;
  const normalizedPendingSearch = pendingSearch.trim().toLocaleLowerCase();
  const filteredPendingWaybills = pendingWaybills.filter((waybill) => {
    if (!normalizedPendingSearch) return true;
    return [
      waybill.waybillNumber,
      waybill.waybillId,
      waybill.skidNumber,
      waybill.dispenserNumber,
      printableDate(waybill.createdAt),
      printableTime(waybill.createdAt),
    ].some((value) =>
      value?.toLocaleLowerCase().includes(normalizedPendingSearch),
    );
  });
  const pendingPageCount = Math.max(
    1,
    Math.ceil(filteredPendingWaybills.length / pendingWaybillsPerPage),
  );
  const activePendingPage = Math.min(pendingPage, pendingPageCount);
  const pendingPageStart = (activePendingPage - 1) * pendingWaybillsPerPage;
  const visiblePendingWaybills = filteredPendingWaybills.slice(
    pendingPageStart,
    pendingPageStart + pendingWaybillsPerPage,
  );
  const previewWaybills = previewSelection
    ? pendingWaybills.filter((waybill) =>
        previewSelection.includes(waybill.waybillId),
      )
    : [];

  useEffect(() => {
    if (!printSelection) return;

    function finishPrinting() {
      setPrintSelection(null);
    }

    window.addEventListener('afterprint', finishPrinting);
    const printTimeout = window.setTimeout(() => window.print(), 0);
    return () => {
      window.clearTimeout(printTimeout);
      window.removeEventListener('afterprint', finishPrinting);
    };
  }, [printSelection]);

  function updateDraft<Key extends keyof OperationsDraft>(
    key: Key,
    value: OperationsDraft[Key],
  ) {
    saveOperationsDraft({ ...draft, [key]: value });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!createAction) {
      setError('The Operations service is unavailable.');
      return;
    }

    if (!draft.skidNumber || !draft.dispenserNumber) {
      setError('Select a skid and dispenser from the search results.');
      return;
    }

    const localDateTimeToIso = (value: string) => {
      if (!value) return null;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    };

    const input = {
      skid_number: draft.skidNumber,
      dispenser_number: draft.dispenserNumber,
      res_pressure: draft.residualPressure,
      start_time: localDateTimeToIso(draft.startTime),
      stop_time: localDateTimeToIso(draft.stopTime),
      initial_kg: draft.initialKg,
      final_kg: draft.finalKg,
    };

    startTransition(async () => {
      const result = await createAction(input);
      if (!result.success) {
        setError(result.error.error);
        return;
      }

      setPendingWaybills((current) => [result.data, ...current]);
      setPendingPage(1);
      showToast('success', 'Operations record saved and waybill created.');
      saveOperationsDraft(initialOperationsDraft);
    });
  }

  return (
    <div className="grid gap-6">
      <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6 print:hidden">
        <div className="mb-5">
          <h2 className="text-lg font-bold">New skid filling</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Record the filling measurements to create an Operations waybill.
          </p>
        </div>

        {optionsError ? (
          <p
            role="alert"
            className="mb-4 rounded-md border border-[var(--warning)]/30 bg-[var(--warning)]/5 p-3 text-sm text-[var(--warning)]"
          >
            {optionsError}
          </p>
        ) : null}

        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <SearchableAssetSelect
            id="operations-skid"
            label="Skid number"
            name="skid_number"
            options={options.skids.map((skid) => ({
              value: skid.skidNum,
              label: skid.skidNum,
            }))}
            placeholder="Search skid number"
            emptyMessage="No matching skid found."
            selectedValue={draft.skidNumber}
            onSelectedValueChange={(value) => updateDraft('skidNumber', value)}
            disabled={!hasSkidOptions || isPending || !hasDraftHydrated}
          />

          <SearchableAssetSelect
            id="operations-dispenser"
            label="Dispenser"
            name="dispenser_number"
            options={options.dispensers.map((dispenser) => ({
              value: dispenser.dispNo,
              label: `${dispenser.dispNo} · ${dispenser.currentKg} kg current`,
            }))}
            placeholder="Search dispenser"
            emptyMessage="No matching dispenser found."
            selectedValue={draft.dispenserNumber}
            onSelectedValueChange={(value) =>
              updateDraft('dispenserNumber', value)
            }
            disabled={!hasDispenserOptions || isPending || !hasDraftHydrated}
          />

          <label className="grid h-fit gap-1.5 self-start text-sm font-semibold">
            Residual pressure (bar)
            <input
              required
              inputMode="decimal"
              name="res_pressure"
              type="number"
              min="0"
              step="0.01"
              value={draft.residualPressure}
              onChange={(event) =>
                updateDraft('residualPressure', event.target.value)
              }
              disabled={isPending || !hasDraftHydrated}
              className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
            />
          </label>

          <label className="grid h-fit gap-1.5 self-start text-sm font-semibold">
            Initial weight (kg)
            <input
              required
              inputMode="decimal"
              name="initial_kg"
              type="number"
              min="0"
              step="0.001"
              value={draft.initialKg}
              onChange={(event) => updateDraft('initialKg', event.target.value)}
              disabled={isPending || !hasDraftHydrated}
              className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
            />
          </label>

          <label className="grid h-fit gap-1.5 self-start text-sm font-semibold">
            Final weight (kg)
            <input
              required
              inputMode="decimal"
              name="final_kg"
              type="number"
              min="0"
              step="0.001"
              value={draft.finalKg}
              onChange={(event) => updateDraft('finalKg', event.target.value)}
              disabled={isPending || !hasDraftHydrated}
              className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
            />
          </label>

          <div className="grid h-fit content-start gap-4 self-start lg:grid-cols-1">
            <label className="grid h-fit gap-1.5 self-start text-sm font-semibold">
              Start time (optional)
              <input
                name="start_time"
                type="datetime-local"
                value={draft.startTime}
                onChange={(event) => updateDraft('startTime', event.target.value)}
                disabled={isPending || !hasDraftHydrated}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
              />
            </label>
            <label className="grid h-fit gap-1.5 self-start text-sm font-semibold">
              Stop time (optional)
              <input
                name="stop_time"
                type="datetime-local"
                value={draft.stopTime}
                onChange={(event) => updateDraft('stopTime', event.target.value)}
                disabled={isPending || !hasDraftHydrated}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-3">
            <PendingButton
              pending={isPending}
              pendingLabel="Saving..."
              idleLabel={
                <>
                  <Save aria-hidden="true" size={16} />
                  Save and create waybill
                </>
              }
              type="submit"
              disabled={!hasOptions || isPending || !hasDraftHydrated}
              className="min-h-11 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)]"
            />
            {!hasOptions ? (
              <p className="text-sm text-[var(--muted)]">
                Register at least one skid and dispenser before recording a
                filling.
              </p>
            ) : null}
          </div>
        </form>

        {error ? (
          <p role="alert" className="mt-4 text-sm font-medium text-red-700">
            {error}
          </p>
        ) : null}
      </section>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Pending waybills</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {pendingWaybills.length} awaiting Logistics
            </p>
          </div>
          <button
            type="button"
            disabled={pendingWaybills.length === 0}
            onClick={() =>
              setPreviewSelection(
                pendingWaybills.map((waybill) => waybill.waybillId),
              )
            }
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer aria-hidden="true" size={16} />
            Print all
          </button>
        </div>

        {pendingWaybills.length === 0 ? (
          <p className="mt-4 rounded-md bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
            No pending waybills.
          </p>
        ) : (
          <>
            <label className="relative mt-4 block max-w-lg">
              <span className="sr-only">Search pending waybills</span>
              <Search
                aria-hidden="true"
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="search"
                value={pendingSearch}
                onChange={(event) => {
                  setPendingSearch(event.target.value);
                  setPendingPage(1);
                }}
                placeholder="Search waybill, skid, dispenser, or date"
                className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] pl-10 pr-3 text-sm font-normal"
              />
            </label>

            {filteredPendingWaybills.length === 0 ? (
              <p className="mt-4 rounded-md bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                No pending waybills match that search.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {visiblePendingWaybills.map((waybill) => (
                  <li
                    key={waybill.waybillId}
                    className="motion-safe:animate-[item-enter_160ms_ease-out] flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {waybill.waybillNumber || 'Pending'} · Skid{' '}
                        {waybill.skidNumber} · Dispenser{' '}
                        {waybill.dispenserNumber}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        Created {printableDate(waybill.createdAt)}{' '}
                        {printableTime(waybill.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Print waybill for skid ${waybill.skidNumber}`}
                      onClick={() =>
                        setPreviewSelection([waybill.waybillId])
                      }
                      className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--bg)]"
                    >
                      <Printer aria-hidden="true" size={16} />
                      Print
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {filteredPendingWaybills.length > 0 ? (
              <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-[var(--muted)]">
                  Showing {pendingPageStart + 1}–
                  {Math.min(
                    pendingPageStart + pendingWaybillsPerPage,
                    filteredPendingWaybills.length,
                  )}{' '}
                  of {filteredPendingWaybills.length}
                </p>
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <button
                    type="button"
                    aria-label="Previous pending waybills page"
                    title="Previous page"
                    disabled={activePendingPage === 1}
                    onClick={() =>
                      setPendingPage((page) => Math.max(1, page - 1))
                    }
                    className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--fg)] transition-all duration-200 active:scale-[0.96] hover:bg-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft aria-hidden="true" size={18} />
                  </button>
                  <span className="min-w-20 text-center text-sm font-medium tabular-nums">
                    Page {activePendingPage} of {pendingPageCount}
                  </span>
                  <button
                    type="button"
                    aria-label="Next pending waybills page"
                    title="Next page"
                    disabled={activePendingPage === pendingPageCount}
                    onClick={() =>
                      setPendingPage((page) =>
                        Math.min(pendingPageCount, page + 1),
                      )
                    }
                    className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--fg)] transition-all duration-200 active:scale-[0.96] hover:bg-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight aria-hidden="true" size={18} />
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      {previewSelection ? (
        <div className="fixed inset-0 z-[100] bg-black/50 p-2 backdrop-blur-sm sm:p-6 print:hidden">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="waybill-preview-title"
            className="mx-auto flex h-full max-h-[calc(100dvh-1rem)] max-w-5xl flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-2xl sm:max-h-[calc(100dvh-3rem)]"
          >
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
              <div>
                <h2 id="waybill-preview-title" className="text-base font-bold">
                  {previewWaybills.length === 1
                    ? 'Waybill preview'
                    : `Pending waybills · ${previewWaybills.length}`}
                </h2>
                <p className="text-sm text-[var(--muted)]">
                  {previewWaybills.length} sheet
                  {previewWaybills.length === 1 ? '' : 's'} selected
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewSelection(null)}
                  className="grid size-10 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]"
                  aria-label="Close print preview"
                  title="Close preview"
                >
                  <X aria-hidden="true" size={18} />
                </button>
                <button
                  type="button"
                  disabled={previewWaybills.length === 0}
                  onClick={() => setPrintSelection(previewSelection)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--brand)] px-3 text-sm font-bold text-[var(--brand-foreground)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Printer aria-hidden="true" size={16} />
                  Print
                </button>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
              <div className="mx-auto w-full max-w-[190mm]">
                {previewWaybills.map((waybill) => (
                  <div key={waybill.waybillId} className="mb-5 last:mb-0">
                    <OperationsPrintout receipt={waybill} />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {printSelection ? (
        <div className="hidden print:block">
          {pendingWaybills
            .filter((waybill) => printSelection.includes(waybill.waybillId))
            .map((waybill) => (
              <div
                key={waybill.waybillId}
                className="print:break-after-page last:print:break-after-auto"
              >
                <OperationsPrintout receipt={waybill} />
              </div>
            ))}
        </div>
      ) : null}
    </div>
  );
}