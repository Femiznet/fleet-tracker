'use client';

'use client';

import { useEffect, useState, useTransition } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import {
  Check,
  ChevronDown,
  RefreshCcw,
  Link2,
  Pencil,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/lib/toasts';
import {
  assignRosterResourcesAction,
  listRegistrationDataAction,
  unassignRosterResourcesAction,
  type ActiveRosterAssignment,
  type RegistrationResource,
  type TruckRegistrationResource,
} from '@/actions/registration';

type SearchOption = { value: string; label: string };

function SearchPicker({
  id,
  label,
  options,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  options: SearchOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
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
      >
        <div className="relative">
          <Autocomplete.Trigger className="flex min-h-11 w-full cursor-text items-center rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 pr-10 text-sm font-normal text-[var(--fg)] outline-none transition-colors hover:border-[var(--brand)]/60 focus-within:ring-2 focus-within:ring-[var(--ring)]">
            <Autocomplete.InputGroup className="w-full">
              <Autocomplete.Input
                id={id}
                aria-label={label}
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
            <Autocomplete.Popup className="z-50 max-h-56 w-[var(--anchor-width)] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-xl">
              <Autocomplete.List>
                {(option: SearchOption) => (
                  <Autocomplete.Item
                    key={option.value}
                    value={option}
                    className="relative flex min-h-10 cursor-pointer select-none items-center rounded-md py-2 pl-8 pr-3 text-sm font-normal outline-none hover:bg-[var(--bg)] data-[active]:bg-[var(--bg)]"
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
                  No matching {label.toLowerCase()} found.
                </Autocomplete.Empty>
              ) : null}
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    </div>
  );
}

export function TruckAssignmentModule() {
  const [drivers, setDrivers] = useState<RegistrationResource[]>([]);
  const [motormates, setMotormates] = useState<RegistrationResource[]>([]);
  const [trucks, setTrucks] = useState<TruckRegistrationResource[]>([]);
  const [assignments, setAssignments] = useState<ActiveRosterAssignment[]>([]);
  const [driverId, setDriverId] = useState('');
  const [truckId, setTruckId] = useState('');
  const [motormateId, setMotormateId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setIsLoading(true);
    setError(null);
    const result = await listRegistrationDataAction();
    if (!result.success) {
      setError(result.error.error);
    } else {
      setDrivers(result.data.drivers ?? []);
      setMotormates(result.data.motormates ?? []);
      setTrucks(result.data.trucks ?? []);
      setAssignments(result.data.assignments ?? []);
    }
    setIsLoading(false);
  }

  useEffect(() => {
    let isCurrent = true;
    void listRegistrationDataAction().then((result) => {
      if (!isCurrent) return;
      if (!result.success) {
        setError(result.error.error);
      } else {
        setDrivers(result.data.drivers ?? []);
        setMotormates(result.data.motormates ?? []);
        setTrucks(result.data.trucks ?? []);
        setAssignments(result.data.assignments ?? []);
      }
      setIsLoading(false);
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  function handleAssign() {
    if (!driverId || !truckId || !motormateId) return;
    setPendingAction('assign');
    startTransition(async () => {
      setError(null);
      const result = await assignRosterResourcesAction({
        driverId,
        truckId,
        motormateId,
      });
      if (!result.success) {
        setPendingAction(null);
        setError(result.error.error);
        showToast('error', result.error.error);
        return;
      }
      setAssignments((current) => [
        ...current.filter((item) => item.driverId !== result.data.driverId),
        result.data,
      ]);
      setDriverId('');
      setTruckId('');
      setMotormateId('');
      setPendingAction(null);
      showToast('success', 'Truck and motormate assignment saved.');
    });
  }

  function startEditingAssignment(assignment: ActiveRosterAssignment) {
    setDriverId(assignment.driverId);
    setTruckId(assignment.truckId ?? '');
    setMotormateId(assignment.motormateId ?? '');
    setDeleteId(null);
  }

  function handleUnassign(assignmentId: string) {
    setPendingAction(`remove-${assignmentId}`);
    startTransition(async () => {
      setError(null);
      const result = await unassignRosterResourcesAction(assignmentId);
      if (!result.success) {
        setPendingAction(null);
        setError(result.error.error);
        showToast('error', result.error.error);
        return;
      }
      setAssignments((current) =>
        current.filter((item) => item.id !== assignmentId),
      );
      setPendingAction(null);
      showToast('success', 'Roster assignment removed.');
    });
  }

  if (isLoading) {
    return (
      <section className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-28 sm:col-span-3" />
      </section>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4"
      >
        <p className="text-sm text-[var(--muted)]">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
        >
          <RefreshCcw aria-hidden="true" size={16} /> Retry
        </button>
      </div>
    );
  }

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <SearchPicker
          id="assignment-truck"
          label="Truck"
          value={truckId}
          onChange={setTruckId}
          placeholder="Search truck"
          options={trucks.map((truck) => ({
            value: truck.id,
            label: truck.truckNum,
          }))}
        />
        <SearchPicker
          id="assignment-driver"
          label="Driver"
          value={driverId}
          onChange={setDriverId}
          placeholder="Search driver"
          options={drivers.map((driver) => ({
            value: driver.id,
            label: driver.name,
          }))}
        />
        <SearchPicker
          id="assignment-motormate"
          label="Motormate"
          value={motormateId}
          onChange={setMotormateId}
          placeholder="Search motormate"
          options={motormates.map((motormate) => ({
            value: motormate.id,
            label: motormate.name,
          }))}
        />
      </div>
      <button
        type="button"
        disabled={
          (isPending && pendingAction === 'assign') ||
          !driverId ||
          !truckId ||
          !motormateId
        }
        onClick={handleAssign}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Link2 aria-hidden="true" size={16} />{' '}
        {isPending && pendingAction === 'assign'
          ? 'Assigning…'
          : 'Assign resources'}
      </button>

      {assignments.length === 0 ? (
        <p className="mt-4 rounded-md border border-dashed border-[var(--border)] p-5 text-center text-sm text-[var(--muted)]">
          No active truck assignments.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {assignments.map((assignment) => (
            <li
              key={assignment.id}
              className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div>
                <p className="text-sm font-semibold">
                  Truck {assignment.truckNum ?? 'Unassigned'} ·{' '}
                  {assignment.driverName}
                </p>
                <p className="text-sm text-[var(--muted)]">
                  Motormate {assignment.motormateName ?? 'Unassigned'}
                </p>
              </div>
              {deleteId === assignment.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[var(--muted)]">
                    Remove assignment?
                  </span>
                  <button
                    type="button"
                    disabled={
                      isPending && pendingAction === `remove-${assignment.id}`
                    }
                    onClick={() => handleUnassign(assignment.id)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--critical)] px-3 text-sm font-semibold text-[var(--critical)]"
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(null)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                  >
                    <X size={14} /> Cancel
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startEditingAssignment(assignment)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
                  >
                    <Pencil size={14} /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={
                      isPending && pendingAction === `remove-${assignment.id}`
                    }
                    onClick={() => setDeleteId(assignment.id)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--critical)]"
                  >
                    <Unlink size={14} /> Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
