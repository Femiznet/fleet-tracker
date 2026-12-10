'use client';

import {
  useCallback,
  useEffect,
  useState,
  useTransition,
  type FormEvent,
} from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  PackageSearch,
  Printer,
  RefreshCcw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { PendingButton } from '@/components/ui/pending-button';
import { Spinner } from '@/components/ui/spinner';
import { showToast } from '@/lib/toasts';
import type {
  LogisticsActionResult,
  LogisticsOptions,
  LogisticsOptionsResult,
  LogisticsPageDataResult,
  LogisticsWaybillsResult,
  LogisticsWaybillSummary,
  OperationsReceipt,
} from '@/lib/cng-operations/ui-types';

const PAGE_SIZE = 5;

type LogisticsModuleProps = {
  initialOptions?: LogisticsOptions;
  initialWaybills?: LogisticsWaybillSummary[];
  initialError?: string | null;
  submitAction?: (input: unknown) => Promise<LogisticsActionResult>;
  listAction?: () => Promise<LogisticsPageDataResult>;
  optionsAction?: () => Promise<LogisticsOptionsResult>;
  waybillsAction?: (input: unknown) => Promise<LogisticsWaybillsResult>;
};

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

function quantity(value: string | null) {
  if (value === null) return '';
  const number = Number(value);
  return Number.isFinite(number)
    ? new Intl.NumberFormat('en-GB', {
        maximumFractionDigits: 3,
        useGrouping: false,
      }).format(number)
    : value;
}

function LogisticsPrintout({ receipt }: { receipt: OperationsReceipt }) {
  return (
    <section className="text-black bg-white w-full max-w-[190mm] mx-auto print:w-[190mm] print:min-h-[277mm] print:[page:waybill]">
      <div className="grid grid-cols-[1fr_auto] items-start gap-3 border-b-2 border-black pb-2">
        <div>
          <p className="text-sm font-black">GAS TECH INTERNATIONAL LIMITED</p>
          <p className="text-[8px] uppercase text-black/70">
            CNG Waybill · Logistics Copy
          </p>
        </div>
        <div className="w-28 border-2 border-black text-center">
          <p className="bg-black px-2 py-1 text-[10px] font-bold uppercase text-white">
            Waybill
          </p>
          <p className="border-b border-black text-[9px] font-bold uppercase">
            Number
          </p>
          <p className="min-h-6 px-2 py-1 text-xs font-bold">
            {receipt.waybillNumber ?? ''}
          </p>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-[1fr_1fr_1.2fr] gap-1">
        <div className="col-span-2 grid grid-cols-2 gap-1">
          <Field
            label="Ship to"
            value={receipt.shipTo}
            className="min-h-[25mm]"
          />
          <Field
            label="Location"
            value={receipt.location}
            className="min-h-[25mm]"
          />
        </div>
        <div className="grid gap-1">
          <CompactField
            label="Order date"
            value={printableDate(receipt.orderDate)}
          />
          <CompactField
            label="Loading station"
            value={receipt.loadingStation}
          />
          <CompactField label="Skid serial number" value={receipt.skidNumber} />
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
            <td className="border border-black/70">
              {quantity(receipt.scmFilled)}
            </td>
            <td className="border border-black/70">
              {quantity(receipt.dischargePressure)} bar
            </td>
            <td className="border border-black/70">
              {quantity(receipt.temperatureC)}°
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-2 flex flex-col border border-black/60">
        <span className="bg-black/10 px-1.5 py-0.5 text-[8px] font-bold uppercase">
          Package(s) in words
        </span>
        <div className="grid min-h-12 grid-cols-3 text-center text-lg font-bold uppercase">
          <span className="grid place-items-center">Compressed</span>
          <span className="grid place-items-center">Natural</span>
          <span className="grid place-items-center">Gas</span>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-4">
        <Field label="Prepared by" value={receipt.preparedByName} />
        <Field label="Name" value={receipt.driverName} />
        <Field label="Signature" />
        <Field
          label="Time credited"
          value={printableTime(receipt.timeCredited)}
        />
        <Field label="Motormate" value={receipt.motormateName} />
        <Field label="Lorry number" value={receipt.truckNumber} />
        <Field label="Signature" />
        <Field label="Departure time" />
        <div className="col-span-4 border border-black/60">
          <span className="block px-1.5 pt-1 text-[8px] font-bold uppercase">
            Authorizing signature
          </span>
          <div className="min-h-[10mm]" />
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <Field
          label="Residual pressure"
          value={`${quantity(receipt.residualPressure)} bar`}
        />
        <Field label="Dispenser no." value={receipt.dispenserNumber} />
      </div>

      <table className="mt-2 w-full table-fixed border-collapse text-center">
        <thead>
          <tr className="bg-black/10 text-[8px] font-bold uppercase">
            <th className="w-[22%] border border-black/70 px-1 py-1">
              Department
            </th>
            <th className="w-[19%] border border-black/70 px-1 py-1">
              Name on duty
            </th>
            <th className="w-[13%] border border-black/70 px-1 py-1">Date</th>
            <th className="w-[12%] border border-black/70 px-1 py-1">Time</th>
            <th className="w-[20%] border border-black/70 px-1 py-1">
              Signature
            </th>
            <th className="w-[14%] border border-black/70 px-1 py-1">
              Total time
            </th>
          </tr>
        </thead>
        <tbody className="text-[8px]">
          {[
            [
              'Skid loading time',
              printableDate(receipt.startTime),
              printableTime(receipt.startTime),
            ],
            [
              'Operation to log',
              printableDate(receipt.createdAt),
              printableTime(receipt.createdAt),
            ],
            ['Logistics to ERP', '', ''],
            ['ERP to logistics', '', ''],
            ['Gate out time', '', ''],
          ].map(([department, date, time]) => (
            <tr key={department} className="h-6">
              <td className="border border-black/70 px-1 text-left font-semibold uppercase">
                {department}
              </td>
              <td className="border border-black/70" />
              <td className="border border-black/70">{date}</td>
              <td className="border border-black/70">{time}</td>
              <td className="border border-black/70" />
              <td className="border border-black/70" />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Field({
  label,
  value = '',
  className = '',
}: {
  label: string;
  value?: string | null;
  className?: string;
}) {
  return (
    <div
      className={`flex min-h-9 flex-col border border-black/60 ${className}`}
    >
      <span className="bg-black/10 px-1.5 py-0.5 text-[8px] font-bold uppercase">
        {label}
      </span>
      <span className="px-1.5 py-1 text-[11px] font-medium">{value ?? ''}</span>
    </div>
  );
}

type SearchableResourceOption = { value: string; label: string };

function SearchableResourcePicker({
  id,
  label,
  options,
  value,
  onChange,
  placeholder,
  emptyMessage,
  required = false,
  disabled = false,
}: {
  id: string;
  label: string;
  options: SearchableResourceOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  emptyMessage: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const selectedOption = options.find((option) => option.value === value);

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
            if (selected) onChange(selected.value);
            setQuery('');
            setIsSearching(false);
            setIsOpen(false);
            return;
          }

          setQuery(nextValue);
          setIsSearching(true);
          setIsOpen(nextValue.trim().length > 0);
          onChange('');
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
                required={required}
                placeholder={placeholder}
                className="w-full bg-transparent outline-none placeholder:text-[var(--muted)]"
                onFocus={() => setIsOpen(false)}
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
                {(option: SearchableResourceOption) => (
                  <Autocomplete.Item
                    key={option.value}
                    value={option}
                    className="relative flex min-h-10 cursor-pointer select-none items-center rounded-md py-2 pl-8 pr-3 text-sm font-normal outline-none hover:bg-[var(--bg)] focus:bg-[var(--bg)] data-[active]:bg-[var(--bg)]"
                  >
                    <span className="absolute left-3 flex h-3.5 w-3.5 items-center justify-center">
                      {option.value === value ? (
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
    </div>
  );
}

function CompactField({
  label,
  value = '',
}: {
  label: string;
  value?: string | null;
}) {
  return (
    <div className="grid min-h-[8mm] grid-cols-[76px_1fr] items-center gap-1">
      <span className="text-[8px] font-semibold">{label}</span>
      <span className="min-h-6 border border-black/60 px-1.5 py-1 text-[11px]">
        {value ?? ''}
      </span>
    </div>
  );
}

export function LogisticsModule({
  initialOptions = { drivers: [], trucks: [], motormates: [] },
  initialWaybills = [],
  initialError = null,
  submitAction,
  listAction,
  optionsAction,
  waybillsAction,
}: LogisticsModuleProps) {
  const [options, setOptions] = useState(initialOptions);
  const [waybills, setWaybills] = useState(initialWaybills);
  const [error, setError] = useState(initialError);
  const [optionsLoading, setOptionsLoading] = useState(
    initialOptions.drivers.length === 0 &&
      initialOptions.trucks.length === 0 &&
      initialOptions.motormates.length === 0,
  );
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [waybillsLoading, setWaybillsLoading] = useState(
    initialWaybills.length === 0,
  );
  const [hasLoadedWaybills, setHasLoadedWaybills] = useState(
    initialWaybills.length > 0,
  );
  const [waybillsError, setWaybillsError] = useState<string | null>(null);
  const [waybillTotal, setWaybillTotal] = useState(initialWaybills.length);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(
    initialWaybills[0]?.waybillId ?? '',
  );
  const [isPending, startTransition] = useTransition();
  const [preview, setPreview] = useState<OperationsReceipt | null>(null);

  const selected =
    waybills.find((waybill) => waybill.waybillId === selectedId) ??
    waybills[0] ??
    null;
  const [orderDate, setOrderDate] = useState(selected?.orderDate ?? '');
  const [loadingStation, setLoadingStation] = useState(
    selected?.loadingStation ?? '',
  );
  const [shipTo, setShipTo] = useState(selected?.shipTo ?? '');
  const [location, setLocation] = useState(selected?.location ?? '');
  const [preparedBy, setPreparedBy] = useState(selected?.preparedByName ?? '');
  const [driverId, setDriverId] = useState(
    selected?.assignment?.driverName ? '' : '',
  );
  const [truckId, setTruckId] = useState('');
  const [motormateId, setMotormateId] = useState('');

  const loadOptions = useCallback(async () => {
    if (!optionsAction) return;
    setOptionsLoading(true);
    setOptionsError(null);
    const result = await optionsAction();
    if (result.success) {
      setOptions(result.data);
    } else {
      setOptionsError(result.error.error);
    }
    setOptionsLoading(false);
  }, [optionsAction]);

  const loadWaybills = useCallback(
    async (nextPage = 1, nextSearch = '') => {
      if (!waybillsAction) return;
      setWaybillsLoading(true);
      setWaybillsError(null);
      const result = await waybillsAction({
        search: nextSearch,
        page: nextPage,
        pageSize: PAGE_SIZE,
      });
      if (result.success) {
        setWaybills(result.data.waybills);
        setWaybillTotal(result.data.total);
        setSelectedId(result.data.waybills[0]?.waybillId ?? '');
        setPage(result.data.page);
        setHasLoadedWaybills(true);
      } else {
        setWaybillsError(result.error.error);
      }
      setWaybillsLoading(false);
    },
    [waybillsAction],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadOptions();
  }, [loadOptions]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadWaybills(1, search);
    }, 150);
    return () => clearTimeout(timeout);
  }, [loadWaybills, search]);

  useEffect(() => {
    if (!preview) return;
    const close = () => setPreview(null);
    window.addEventListener('afterprint', close);
    return () => window.removeEventListener('afterprint', close);
  }, [preview]);

  const filtered = waybills;

  const pageCount = Math.max(1, Math.ceil(waybillTotal / PAGE_SIZE));
  const activePage = Math.min(page, pageCount);
  const visible = filtered;

  async function retry() {
    if (!optionsAction && !waybillsAction) {
      if (!listAction) return;
      setError(null);
      const result = await listAction();
      if (!result.success) {
        setError(result.error.error);
      } else {
        setOptions(result.data.options);
        setWaybills(result.data.waybills);
        setWaybillTotal(result.data.waybills.length);
        setSelectedId(result.data.waybills[0]?.waybillId ?? '');
      }
      return;
    }
    await Promise.all([loadOptions(), loadWaybills(page, search)]);
  }

  function chooseWaybill(waybill: LogisticsWaybillSummary) {
    setSelectedId(waybill.waybillId);
    setDriverId(
      options.drivers.find(
        (driver) => driver.name === waybill.assignment?.driverName,
      )?.id ?? '',
    );
    setTruckId(
      options.trucks.find(
        (truck) => truck.truckNum === waybill.assignment?.truckNumber,
      )?.id ?? '',
    );
    setMotormateId(
      options.motormates.find(
        (motormate) => motormate.name === waybill.assignment?.motormateName,
      )?.id ?? '',
    );
    setOrderDate(waybill.orderDate ?? '');
    setLoadingStation(waybill.loadingStation ?? '');
    setShipTo(waybill.shipTo ?? '');
    setLocation(waybill.location ?? '');
    setPreparedBy(waybill.preparedByName ?? '');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submitAction || !selected) return;
    if (!driverId || !truckId || !motormateId) {
      setError(
        'Select a driver, truck, and motormate from the search results.',
      );
      showToast(
        'error',
        'Select a driver, truck, and motormate from the search results.',
      );
      return;
    }

    startTransition(async () => {
      setError(null);
      const result = await submitAction({
        waybill_id: selected.waybillId,
        order_date: orderDate,
        loading_station: loadingStation,
        ship_to: shipTo,
        location: location || null,
        prepared_by_name: preparedBy,
        driver_id: driverId,
        truck_id: truckId,
        motormate_id: motormateId,
      });

      if (!result.success) {
        setError(result.error.error);
        showToast('error', result.error.error);
        return;
      }

      showToast('success', 'Logistics details saved and handed to ERP.');
      setWaybills((current) =>
        current.filter((item) => item.waybillId !== selected.waybillId),
      );
      setPreview(result.data.snapshot);
    });
  }

  if (error && !waybillsLoading && !optionsLoading) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4"
      >
        <p className="text-sm text-[var(--muted)]">{error}</p>
        <button
          type="button"
          onClick={retry}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
        >
          <RefreshCcw aria-hidden="true" size={16} /> Retry
        </button>
      </div>
    );
  }

  if (waybillsLoading && !hasLoadedWaybills) {
    return (
      <div
        className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]"
        aria-busy="true"
      >
        <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
          <Skeleton className="block h-6 w-40" />
          <Skeleton className="mt-4 block h-11 w-full" />
          <div className="mt-3 grid gap-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="block h-16 w-full" />
            ))}
          </div>
        </section>
        <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-5">
          <Skeleton className="block h-6 w-48" />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className="block h-11 w-full" />
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (waybillsError && !hasLoadedWaybills) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4"
      >
        <p className="text-sm text-[var(--muted)]">{waybillsError}</p>
        <button
          type="button"
          onClick={() => loadWaybills(page, search)}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
        >
          <RefreshCcw aria-hidden="true" size={16} /> Retry
        </button>
      </div>
    );
  }

  if (waybills.length === 0 && !waybillsLoading) {
    return (
      <div className="grid min-h-64 place-items-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--card)] p-6 text-center">
        <div>
          <PackageSearch
            aria-hidden="true"
            size={28}
            className="mx-auto text-[var(--muted)]"
          />
          <h2 className="mt-3 font-bold">
            No waybills are waiting for Logistics
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Completed Operations waybills will appear here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]"
      aria-busy={waybillsLoading}
    >
      <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold">Pending waybills</h2>
            <p className="text-sm text-[var(--muted)]">
              {filtered.length} in the queue
            </p>
          </div>
          <button
            type="button"
            onClick={retry}
            aria-label="Refresh pending waybills"
            disabled={waybillsLoading || optionsLoading}
            className="grid size-10 place-items-center rounded-lg border border-[var(--border)] transition-all duration-200 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {waybillsLoading || optionsLoading ? (
              <Spinner
                label="Refreshing pending waybills"
                className="size-4 text-[var(--brand)]"
              />
            ) : (
              <RefreshCcw aria-hidden="true" size={17} />
            )}
          </button>
        </div>

        <label className="relative mt-4 block">
          <span className="sr-only">Search waybills</span>
          <Search
            aria-hidden="true"
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Skid, dispenser, or waybill"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] pl-9 pr-10 text-sm"
          />
          {waybillsLoading ? (
            <span className="absolute right-3 top-1/2 -translate-y-1/2">
              <Spinner
                label="Searching pending waybills"
                className="size-4 text-[var(--brand)]"
              />
            </span>
          ) : null}
        </label>

        {waybillsError ? (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3"
          >
            <p className="text-sm text-[var(--muted)]">{waybillsError}</p>
            <button
              type="button"
              onClick={() => void loadWaybills(page, search)}
              className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
            >
              <RefreshCcw aria-hidden="true" size={15} /> Retry
            </button>
          </div>
        ) : null}

        {visible.length === 0 ? (
          <p className="mt-4 rounded-md bg-[var(--surface)] p-3 text-sm text-[var(--muted)]">
            {waybillsLoading
              ? 'Loading matching waybills…'
              : 'No matching waybills.'}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {visible.map((waybill) => (
              <li
                key={waybill.waybillId}
                className="motion-safe:animate-[item-enter_160ms_ease-out]"
              >
                <button
                  type="button"
                  onClick={() => chooseWaybill(waybill)}
                  className={`w-full py-3 text-left ${selectedId === waybill.waybillId ? 'text-[var(--brand)]' : 'text-[var(--fg)]'}`}
                >
                  <span className="block text-sm font-bold">
                    Skid {waybill.skidNumber}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--muted)]">
                    Dispenser {waybill.dispenserNumber} ·{' '}
                    {waybill.waybillNumber ?? 'Pending'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
          <button
            type="button"
            aria-label="Previous page"
            disabled={activePage === 1 || waybillsLoading}
            onClick={() =>
              void loadWaybills(Math.max(1, activePage - 1), search)
            }
            className="grid size-10 place-items-center rounded-lg border border-[var(--border)] transition-all duration-200 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-sm text-[var(--muted)]">
            Page {activePage} of {pageCount}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={activePage === pageCount || waybillsLoading}
            onClick={() =>
              void loadWaybills(Math.min(pageCount, activePage + 1), search)
            }
            className="grid size-10 place-items-center rounded-lg border border-[var(--border)] transition-all duration-200 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </section>

      {selected ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase text-[var(--brand)]">
              Logistics details
            </p>
            <h2 className="mt-1 text-lg font-bold">
              Skid {selected.skidNumber}
            </h2>
            <p className="text-sm text-[var(--muted)]">
              Waybill {selected.waybillNumber ?? 'Pending'} · Dispenser{' '}
              {selected.dispenserNumber}
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <label className="grid gap-1.5 text-sm font-semibold">
              Order date
              <input
                required
                type="date"
                value={orderDate}
                onChange={(event) => setOrderDate(event.target.value)}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              Loading station
              <input
                required
                maxLength={255}
                value={loadingStation}
                onChange={(event) => setLoadingStation(event.target.value)}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              Ship to
              <input
                required
                maxLength={255}
                value={shipTo}
                onChange={(event) => setShipTo(event.target.value)}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              Location
              <input
                maxLength={255}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">
              Prepared by
              <input
                required
                maxLength={255}
                value={preparedBy}
                onChange={(event) => setPreparedBy(event.target.value)}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
              />
            </label>
            {optionsError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--critical)]/30 p-3 sm:col-span-2"
              >
                <p className="text-sm text-[var(--muted)]">{optionsError}</p>
                <button
                  type="button"
                  onClick={loadOptions}
                  className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                >
                  <RefreshCcw aria-hidden="true" size={15} /> Retry
                </button>
              </div>
            ) : null}
            <SearchableResourcePicker
              id="logistics-driver"
              label="Driver"
              required
              disabled={optionsLoading}
              options={options.drivers.map((driver) => ({
                value: driver.id,
                label: driver.name,
              }))}
              value={driverId}
              onChange={setDriverId}
              placeholder="Search driver"
              emptyMessage="No matching driver found."
            />
            <SearchableResourcePicker
              id="logistics-truck"
              label="Truck"
              required
              disabled={optionsLoading}
              options={options.trucks.map((truck) => ({
                value: truck.id,
                label: truck.truckNum,
              }))}
              value={truckId}
              onChange={setTruckId}
              placeholder="Search truck"
              emptyMessage="No matching truck found."
            />
            <div className="sm:col-span-2">
              <SearchableResourcePicker
                id="logistics-motormate"
                label="Motormate"
                required
                disabled={optionsLoading}
                options={options.motormates.map((motormate) => ({
                  value: motormate.id,
                  label: motormate.name,
                }))}
                value={motormateId}
                onChange={setMotormateId}
                placeholder="Search motormate"
                emptyMessage="No matching motormate found."
              />
            </div>

            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <PendingButton
                pending={isPending}
                pendingLabel="Submitting..."
                idleLabel={
                  <>
                    <Save aria-hidden="true" size={16} /> Save and handoff to
                    ERP
                  </>
                }
                type="submit"
                className="min-h-11 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)]"
              />
            </div>
          </form>
        </section>
      ) : null}

      {preview ? (
        <div className="fixed inset-0 z-[100] overflow-auto bg-black/50 p-2 backdrop-blur-sm sm:p-6 print:hidden">
          <section
            role="dialog"
            aria-modal="true"
            className="mx-auto max-w-5xl rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 shadow-2xl sm:p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">Logistics waybill preview</h2>
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label="Close preview"
                className="grid size-10 place-items-center rounded-lg border border-[var(--border)]"
              >
                <X size={18} />
              </button>
            </div>
            <LogisticsPrintout receipt={preview} />
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)]"
              >
                <Printer size={16} /> Print
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
