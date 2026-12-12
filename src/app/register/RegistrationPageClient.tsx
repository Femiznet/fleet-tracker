'use client';

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  PackagePlus,
  Upload,
} from 'lucide-react';
import { registerSkidAction } from '@/actions/skids';
import { announceFleetDataChanged } from '@/lib/events/fleet-data-events';
import { useToastStore } from '@/stores/toasts';
import {
  useSkidRegistrationDraftHydration,
  useSkidRegistrationDraftStore,
  type SkidRegistrationDraft,
  type SpreadsheetFormat,
} from '@/stores/skid-registration-drafts';
import {
  skidExportFields,
  skidImportFields,
  type SkidExportField,
  type SkidImportField,
} from '@/lib/skids/skid-spreadsheet-fields';
import { SkidInventoryManager } from './SkidInventoryManager';
import { TruckShortNumberManager } from './TruckShortNumberManager';
import { SafeModule } from '@/components/ui/safe-module';
import { DriverRegistrationModule } from '@/components/modules/registration/DriverRegistrationModule';
import { MotormateRegistrationModule } from '@/components/modules/registration/MotormateRegistrationModule';
import { TruckAssignmentModule } from '@/components/modules/registration/TruckAssignmentModule';
import { RegistrationSpreadsheetToolsModule } from '@/components/modules/registration/RegistrationSpreadsheetToolsModule';
import { PendingButton } from '@/components/ui/pending-button';

type ImportIssue = {
  row: number;
  column: string;
  message: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isImportIssue(value: unknown): value is ImportIssue {
  return (
    isRecord(value) &&
    typeof value.row === 'number' &&
    typeof value.column === 'string' &&
    typeof value.message === 'string'
  );
}

function spreadsheetDownloadHref(
  path: string,
  format: SpreadsheetFormat,
  fields: string[],
) {
  const search = new URLSearchParams({
    format,
    fields: JSON.stringify(fields),
  });
  return `${path}?${search.toString()}`;
}

const skidStateOptions = [
  { value: 'empty', label: 'Empty' },
  { value: 'loading', label: 'Loading' },
  { value: 'loaded', label: 'Loaded' },
  { value: 'on_hold', label: 'On hold' },
] as const;

const registrationTypes = [
  { key: 'skids', label: 'Skids' },
  { key: 'trucks', label: 'Assigned trucks' },
  { key: 'customers', label: 'Customers' },
  { key: 'drivers', label: 'Drivers' },
  { key: 'motormates', label: 'Motormates' },
  { key: 'other', label: 'Other records' },
] as const;

type RegistrationCategory = (typeof registrationTypes)[number]['key'];

function defaultLocation(locations: string[]) {
  return (
    locations.find(
      (location) => location.trim().toLocaleUpperCase() === 'GASTECH PLANT',
    ) ?? ''
  );
}

function suggestedSlugNumber(skidNum: string) {
  const digits = skidNum.replace(/[^0-9]/g, '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}

export function RegistrationPageClient({
  locations,
  locationsError,
}: {
  locations: string[];
  locationsError: string | null;
}) {
  const hasDraftHydrated = useSkidRegistrationDraftHydration();
  const form = useSkidRegistrationDraftStore(
    (state) => state.registrationDraft,
  );
  const isSlugNumCustomized = useSkidRegistrationDraftStore(
    (state) => state.isSlugNumCustomized,
  );
  const selectedImportFields = useSkidRegistrationDraftStore(
    (state) => state.selectedImportFields,
  );
  const selectedExportFields = useSkidRegistrationDraftStore(
    (state) => state.selectedExportFields,
  );
  const importFormat = useSkidRegistrationDraftStore(
    (state) => state.importFormat,
  );
  const exportFormat = useSkidRegistrationDraftStore(
    (state) => state.exportFormat,
  );
  const hydrationError = useSkidRegistrationDraftStore(
    (state) => state.hydrationError,
  );
  const updateRegistrationDraft = useSkidRegistrationDraftStore(
    (state) => state.updateRegistrationDraft,
  );
  const setSlugNumCustomized = useSkidRegistrationDraftStore(
    (state) => state.setSlugNumCustomized,
  );
  const resetRegistrationDraft = useSkidRegistrationDraftStore(
    (state) => state.resetRegistrationDraft,
  );
  const setSelectedImportFields = useSkidRegistrationDraftStore(
    (state) => state.setSelectedImportFields,
  );
  const setSelectedExportFields = useSkidRegistrationDraftStore(
    (state) => state.setSelectedExportFields,
  );
  const setImportFormat = useSkidRegistrationDraftStore(
    (state) => state.setImportFormat,
  );
  const setExportFormat = useSkidRegistrationDraftStore(
    (state) => state.setExportFormat,
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const showToast = useToastStore((state) => state.showToast);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImportPending, setIsImportPending] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importIssues, setImportIssues] = useState<ImportIssue[]>([]);
  const [inventoryRefreshVersion, setInventoryRefreshVersion] = useState(0);
  const [isSpreadsheetToolsOpen, setIsSpreadsheetToolsOpen] = useState(false);
  const [activeSpreadsheetPanel, setActiveSpreadsheetPanel] = useState<
    'import' | 'export' | null
  >(null);
  const spreadsheetToolsRef = useRef<HTMLElement>(null);
  const activeSpreadsheetPanelRef = useRef<HTMLDivElement>(null);
  const [activeCategory, setActiveCategory] =
    useState<RegistrationCategory>('skids');

  useEffect(() => {
    if (!hasDraftHydrated || form.currentLoc || locations.length === 0) return;
    updateRegistrationDraft({ currentLoc: defaultLocation(locations) });
  }, [form.currentLoc, hasDraftHydrated, locations, updateRegistrationDraft]);

  function notifySkidInventoryChanged() {
    announceFleetDataChanged();
    setInventoryRefreshVersion((version) => version + 1);
  }

  useEffect(() => {
    if (!isSpreadsheetToolsOpen) return;

    function closeOnOutsidePointer(event: PointerEvent) {
      const section = spreadsheetToolsRef.current;
      if (!section || !(event.target instanceof Node)) return;
      if (!section.contains(event.target)) {
        setActiveSpreadsheetPanel(null);
        setIsSpreadsheetToolsOpen(false);
        return;
      }
      const activePanel = activeSpreadsheetPanelRef.current;
      if (activePanel && !activePanel.contains(event.target)) {
        setActiveSpreadsheetPanel(null);
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () =>
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [activeSpreadsheetPanel, isSpreadsheetToolsOpen]);

  function updateForm(next: Partial<SkidRegistrationDraft>) {
    updateRegistrationDraft(next);
    setError(null);
  }

  function toggleImportField(field: SkidImportField) {
    if (field === 'skidNum') return;
    setSelectedImportFields(
      selectedImportFields.includes(field)
        ? selectedImportFields.filter((value) => value !== field)
        : [...selectedImportFields, field],
    );
    setImportError(null);
    setImportIssues([]);
  }

  function toggleExportField(field: SkidExportField) {
    if (field === 'skidNum') return;
    setSelectedExportFields(
      selectedExportFields.includes(field)
        ? selectedExportFields.filter((value) => value !== field)
        : [...selectedExportFields, field],
    );
  }

  async function handleBulkImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setImportError(null);
    setImportIssues([]);

    if (!importFile) {
      setImportError('Choose an .xlsx or .csv file to import.');
      return;
    }

    setIsImportPending(true);
    try {
      const body = new FormData();
      body.append('file', importFile);
      body.append('fields', JSON.stringify(selectedImportFields));
      const response = await fetch('/api/skids/import', {
        method: 'POST',
        body,
      });
      const payload: unknown = await response.json();
      if (!isRecord(payload)) {
        throw new Error('The import service returned an invalid response.');
      }

      const issues = Array.isArray(payload.errors)
        ? payload.errors.filter(isImportIssue)
        : [];
      setImportIssues(issues);

      if (!response.ok) {
        setImportError(
          typeof payload.error === 'string'
            ? payload.error
            : `Import failed with status ${response.status}.`,
        );
        return;
      }

      if (
        typeof payload.createdCount !== 'number' ||
        typeof payload.skippedCount !== 'number'
      ) {
        throw new Error('The import service returned an invalid summary.');
      }

      const summary = {
        createdCount: payload.createdCount,
        skippedCount: payload.skippedCount,
      };
      const importedMessage =
        `Imported ${summary.createdCount} skid${summary.createdCount === 1 ? '' : 's'}.` +
        (summary.skippedCount > 0
          ? ` Skipped ${summary.skippedCount} row${summary.skippedCount === 1 ? '' : 's'}; review the row errors.`
          : '');
      showToast(
        summary.skippedCount > 0 ? 'error' : 'success',
        importedMessage,
      );
      if (summary.createdCount > 0) notifySkidInventoryChanged();
    } catch (caught) {
      setImportError(
        caught instanceof Error
          ? caught.message
          : 'Failed to import the spreadsheet.',
      );
    } finally {
      setIsImportPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      try {
        const result = await registerSkidAction({
          ...form,
          skidNum: form.skidNum.trim(),
          slugNum: form.slugNum.trim() || null,
        });

        if (!result.success) {
          setError(result.error.error);
          return;
        }

        notifySkidInventoryChanged();
        showToast('success', `Skid ${result.data.skidNum} was registered.`);
        resetRegistrationDraft(defaultLocation(locations));
      } catch (caught) {
        setError(
          caught instanceof Error ? caught.message : 'Failed to register skid',
        );
      }
    });
  }

  const locationDisabled =
    !hasDraftHydrated ||
    isPending ||
    Boolean(locationsError) ||
    locations.length === 0;

  return (
    <div className="space-y-5">
      {!hasDraftHydrated ? (
        <p role="status" className="text-sm text-[var(--muted)]">
          Restoring saved skid form values…
        </p>
      ) : null}
      {hydrationError ? (
        <p
          role="alert"
          className="rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
        >
          {hydrationError}
        </p>
      ) : null}

      <section
        aria-label="Registration categories"
        className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5"
      >
        <div className="mb-4">
          <h2 className="text-sm font-bold">Choose what to register</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Select a registration category.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {registrationTypes.map((type) => {
            const isAvailable =
              type.key === 'skids' ||
              type.key === 'trucks' ||
              type.key === 'drivers' ||
              type.key === 'motormates';
            return (
              <li key={type.key}>
                <button
                  type="button"
                  aria-pressed={activeCategory === type.key}
                  disabled={!isAvailable}
                  onClick={() => setActiveCategory(type.key)}
                  className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left ${
                    activeCategory === type.key
                      ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                      : isAvailable
                        ? 'border-[var(--border)] bg-[var(--card)] text-[var(--fg)]'
                        : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] opacity-75'
                  }`}
                >
                  <span className="text-sm font-semibold">{type.label}</span>
                  {isAvailable ? (
                    <PackagePlus aria-hidden="true" size={16} />
                  ) : (
                    <span className="text-[10px] font-semibold">Soon</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {activeCategory === 'drivers' ? (
        <div className="space-y-5">
          <SafeModule
            fallback={
              <p role="alert" className="text-sm text-[var(--muted)]">
                Driver registration could not be displayed.
              </p>
            }
          >
            <DriverRegistrationModule />
          </SafeModule>
          <SafeModule
            fallback={
              <p role="alert" className="text-sm text-[var(--muted)]">
                Driver spreadsheet tools could not be displayed.
              </p>
            }
          >
            <RegistrationSpreadsheetToolsModule kind="drivers" />
          </SafeModule>
        </div>
      ) : null}

      {activeCategory === 'motormates' ? (
        <div className="space-y-5">
          <SafeModule
            fallback={
              <p role="alert" className="text-sm text-[var(--muted)]">
                Motormate registration could not be displayed.
              </p>
            }
          >
            <MotormateRegistrationModule />
          </SafeModule>
          <SafeModule
            fallback={
              <p role="alert" className="text-sm text-[var(--muted)]">
                Motormate spreadsheet tools could not be displayed.
              </p>
            }
          >
            <RegistrationSpreadsheetToolsModule kind="motormates" />
          </SafeModule>
        </div>
      ) : null}

      {activeCategory === 'trucks' ? (
        <div className="space-y-5">
          <SafeModule
            fallback={
              <p role="alert" className="text-sm text-[var(--muted)]">
                Truck assignments could not be displayed.
              </p>
            }
          >
            <TruckAssignmentModule />
          </SafeModule>
          <SafeModule
            fallback={
              <p role="alert" className="text-sm text-[var(--muted)]">
                Truck setup could not be displayed.
              </p>
            }
          >
            <TruckShortNumberManager />
          </SafeModule>
          <SafeModule
            fallback={
              <p role="alert" className="text-sm text-[var(--muted)]">
                Assignment spreadsheet tools could not be displayed.
              </p>
            }
          >
            <RegistrationSpreadsheetToolsModule kind="assignments" />
          </SafeModule>
        </div>
      ) : null}

      {activeCategory === 'skids' ? (
        <>
          <section
            ref={spreadsheetToolsRef}
            aria-label="Spreadsheet tools"
            onBlurCapture={(event) => {
              if (
                event.relatedTarget instanceof Node &&
                !event.currentTarget.contains(event.relatedTarget)
              ) {
                setActiveSpreadsheetPanel(null);
                setIsSpreadsheetToolsOpen(false);
              }
            }}
            className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6"
          >
            <button
              type="button"
              aria-expanded={isSpreadsheetToolsOpen}
              aria-controls="skid-spreadsheet-panel"
              onClick={() => setIsSpreadsheetToolsOpen((isOpen) => !isOpen)}
              className="flex w-full items-center justify-between gap-3 rounded-xl text-left"
            >
              <span className="flex min-w-0 items-center gap-3">
                <FileSpreadsheet
                  aria-hidden="true"
                  size={19}
                  className="shrink-0 text-[var(--brand)]"
                />
                <span className="min-w-0">
                  <span
                    id="skid-spreadsheet-title"
                    role="heading"
                    aria-level={2}
                    className="block font-bold"
                  >
                    Spreadsheet tools
                  </span>
                  <span className="block text-sm text-[var(--muted)]">
                    Import or export skid spreadsheets
                  </span>
                </span>
              </span>
              <ChevronDown
                aria-hidden="true"
                size={18}
                className={`shrink-0 transition-transform ${
                  isSpreadsheetToolsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isSpreadsheetToolsOpen ? (
              <div id="skid-spreadsheet-panel" className="mt-5">
                <p className="mb-5 text-sm text-[var(--muted)]">
                  Import multiple skids or download a current inventory backup.
                  Imports accept .xlsx and .csv files, up to 5,000 rows.
                </p>
                <div className="grid gap-3">
                  <div
                    ref={
                      activeSpreadsheetPanel === 'import'
                        ? activeSpreadsheetPanelRef
                        : null
                    }
                    onBlurCapture={(event) => {
                      if (
                        event.relatedTarget instanceof Node &&
                        !event.currentTarget.contains(event.relatedTarget)
                      ) {
                        setActiveSpreadsheetPanel(null);
                      }
                    }}
                    className="rounded-2xl border border-[var(--border)] p-3 sm:p-4"
                  >
                    <button
                      type="button"
                      aria-expanded={activeSpreadsheetPanel === 'import'}
                      aria-controls="skid-import-panel"
                      onClick={() =>
                        setActiveSpreadsheetPanel((active) =>
                          active === 'import' ? null : 'import',
                        )
                      }
                      className="flex min-h-12 w-full items-center justify-between gap-3 text-left"
                    >
                      <span>
                        <span
                          role="heading"
                          aria-level={3}
                          className="block font-bold"
                        >
                          Import skids
                        </span>
                        <span className="block text-sm text-[var(--muted)]">
                          Bulk add from .xlsx or .csv
                        </span>
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        size={18}
                        className={`shrink-0 transition-transform ${
                          activeSpreadsheetPanel === 'import'
                            ? 'rotate-180'
                            : ''
                        }`}
                      />
                    </button>

                    {activeSpreadsheetPanel === 'import' ? (
                      <div id="skid-import-panel" className="mt-4 space-y-4">
                        <p className="text-sm text-[var(--muted)]">
                          Valid rows are added. Rows with errors are skipped and
                          listed with their row and column. Slugs are suggested
                          from the skid number.
                        </p>

                        <form onSubmit={handleBulkImport} className="space-y-4">
                          <fieldset>
                            <legend className="mb-2 text-sm font-semibold">
                              Fields to import
                            </legend>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {skidImportFields.map((field) => (
                                <label
                                  key={field.key}
                                  className="flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
                                >
                                  <input
                                    type="checkbox"
                                    checked={selectedImportFields.includes(
                                      field.key,
                                    )}
                                    disabled={
                                      !hasDraftHydrated ||
                                      field.required ||
                                      isImportPending
                                    }
                                    onChange={() =>
                                      toggleImportField(field.key)
                                    }
                                    className="size-4 accent-[var(--brand)]"
                                  />
                                  <span>
                                    {field.label}
                                    {field.required ? ' (required)' : ''}
                                  </span>
                                </label>
                              ))}
                            </div>
                          </fieldset>

                          <label className="grid gap-1.5 text-sm font-semibold">
                            Spreadsheet file
                            <input
                              type="file"
                              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                              disabled={!hasDraftHydrated || isImportPending}
                              onChange={(event) => {
                                setImportFile(event.target.files?.[0] ?? null);
                                setImportError(null);
                                setImportIssues([]);
                              }}
                              className="block min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--input-bg)] p-2 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-[var(--brand-soft)] file:px-3 file:py-1.5 file:font-semibold file:text-[var(--brand)]"
                            />
                            <span className="text-xs font-normal text-[var(--muted)]">
                              Browsers clear selected files on refresh; choose
                              the spreadsheet again after reloading.
                            </span>
                          </label>

                          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end sm:gap-3">
                            <label className="grid gap-1.5 text-sm font-semibold">
                              Template format
                              <select
                                value={importFormat}
                                onChange={(event) =>
                                  setImportFormat(
                                    event.target.value === 'csv'
                                      ? 'csv'
                                      : 'xlsx',
                                  )
                                }
                                disabled={!hasDraftHydrated || isImportPending}
                                className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)]"
                              >
                                <option value="xlsx">Excel (.xlsx)</option>
                                <option value="csv">CSV (.csv)</option>
                              </select>
                            </label>
                            <a
                              href={spreadsheetDownloadHref(
                                '/api/skids/template',
                                importFormat,
                                selectedImportFields,
                              )}
                              aria-disabled={!hasDraftHydrated}
                              onClick={(event) => {
                                if (!hasDraftHydrated) event.preventDefault();
                              }}
                              className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:bg-[var(--surface)] sm:w-auto ${
                                hasDraftHydrated
                                  ? ''
                                  : 'pointer-events-none opacity-50'
                              }`}
                            >
                              <Download aria-hidden="true" size={16} />
                              Download template
                            </a>
                            <PendingButton
                              pending={isImportPending}
                              pendingLabel="Importing..."
                              idleLabel={
                                <>
                                  <Upload aria-hidden="true" size={16} />
                                  Import file
                                </>
                              }
                              type="submit"
                              disabled={!hasDraftHydrated || isImportPending}
                              className="min-h-11 w-full rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-bold text-[var(--brand-foreground)] hover:brightness-95 sm:w-auto"
                            />
                          </div>
                        </form>

                        {importError ? (
                          <p
                            role="alert"
                            className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
                          >
                            {importError}
                          </p>
                        ) : null}
                        {importIssues.length > 0 ? (
                          <div className="max-h-64 overflow-auto rounded-lg border border-[var(--border)]">
                            <table className="w-full text-left text-xs">
                              <thead className="sticky top-0 bg-[var(--surface)]">
                                <tr>
                                  <th
                                    scope="col"
                                    className="px-3 py-2 font-semibold"
                                  >
                                    Row
                                  </th>
                                  <th
                                    scope="col"
                                    className="px-3 py-2 font-semibold"
                                  >
                                    Column
                                  </th>
                                  <th
                                    scope="col"
                                    className="px-3 py-2 font-semibold"
                                  >
                                    Issue
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {importIssues.map((issue, index) => (
                                  <tr
                                    key={`${issue.row}-${issue.column}-${index}`}
                                    className="border-t border-[var(--border)]"
                                  >
                                    <td className="px-3 py-2">{issue.row}</td>
                                    <td className="px-3 py-2">
                                      {issue.column}
                                    </td>
                                    <td className="px-3 py-2">
                                      {issue.message}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div
                    ref={
                      activeSpreadsheetPanel === 'export'
                        ? activeSpreadsheetPanelRef
                        : null
                    }
                    onBlurCapture={(event) => {
                      if (
                        event.relatedTarget instanceof Node &&
                        !event.currentTarget.contains(event.relatedTarget)
                      ) {
                        setActiveSpreadsheetPanel(null);
                      }
                    }}
                    className="rounded-2xl border border-[var(--border)] p-3 sm:p-4"
                  >
                    <button
                      type="button"
                      aria-expanded={activeSpreadsheetPanel === 'export'}
                      aria-controls="skid-export-panel"
                      onClick={() =>
                        setActiveSpreadsheetPanel((active) =>
                          active === 'export' ? null : 'export',
                        )
                      }
                      className="flex min-h-12 w-full items-center justify-between gap-3 text-left"
                    >
                      <span>
                        <span
                          role="heading"
                          aria-level={3}
                          className="block font-bold"
                        >
                          Export inventory
                        </span>
                        <span className="block text-sm text-[var(--muted)]">
                          Download a current skid backup
                        </span>
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        size={18}
                        className={`shrink-0 transition-transform ${
                          activeSpreadsheetPanel === 'export'
                            ? 'rotate-180'
                            : ''
                        }`}
                      />
                    </button>

                    {activeSpreadsheetPanel === 'export' ? (
                      <div id="skid-export-panel" className="mt-4 space-y-4">
                        <p className="text-sm text-[var(--muted)]">
                          Choose the fields to include. Current locations are
                          read from each skid record; slug numbers are omitted.
                        </p>
                        <fieldset>
                          <legend className="mb-2 text-sm font-semibold">
                            Fields to export
                          </legend>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {skidExportFields.map((field) => (
                              <label
                                key={field.key}
                                className="flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedExportFields.includes(
                                    field.key,
                                  )}
                                  disabled={!hasDraftHydrated || field.required}
                                  onChange={() => toggleExportField(field.key)}
                                  className="size-4 accent-[var(--brand)]"
                                />
                                <span>
                                  {field.label}
                                  {field.required ? ' (required)' : ''}
                                </span>
                              </label>
                            ))}
                          </div>
                        </fieldset>

                        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end sm:gap-3">
                          <label className="grid gap-1.5 text-sm font-semibold">
                            Export format
                            <select
                              value={exportFormat}
                              onChange={(event) =>
                                setExportFormat(
                                  event.target.value === 'csv' ? 'csv' : 'xlsx',
                                )
                              }
                              disabled={!hasDraftHydrated}
                              className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)] disabled:opacity-50"
                            >
                              <option value="xlsx">Excel (.xlsx)</option>
                              <option value="csv">CSV (.csv)</option>
                            </select>
                          </label>
                          <a
                            href={spreadsheetDownloadHref(
                              '/api/skids/export',
                              exportFormat,
                              selectedExportFields,
                            )}
                            aria-disabled={!hasDraftHydrated}
                            onClick={(event) => {
                              if (!hasDraftHydrated) event.preventDefault();
                            }}
                            className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-bold text-[var(--brand-foreground)] hover:brightness-95 sm:w-auto ${
                              hasDraftHydrated
                                ? ''
                                : 'pointer-events-none opacity-50'
                            }`}
                          >
                            <Download aria-hidden="true" size={16} />
                            Export inventory
                          </a>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          <section
            aria-labelledby="register-skid-title"
            className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6"
          >
            <div className="mb-5 flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
                <PackagePlus aria-hidden="true" size={19} />
              </span>
              <div>
                <h2 id="register-skid-title" className="text-lg font-bold">
                  Register a skid
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  New skids are company-owned. Set the current location and
                  state to match where the skid is now. The optional 4-digit
                  slug is suggested from the last four digits of the skid number
                  and can be edited.
                </p>
              </div>
            </div>

            {locationsError ? (
              <p
                role="alert"
                className="mb-4 rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
              >
                Geofence locations could not be loaded: {locationsError}
              </p>
            ) : null}

            {!locationsError && locations.length === 0 ? (
              <p
                role="alert"
                className="mb-4 rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
              >
                No geofence locations are configured. Add a geofence before
                registering a skid.
              </p>
            ) : null}

            {!locationsError && locations.length > 0 && !form.currentLoc ? (
              <p
                role="status"
                className="mb-4 rounded-xl bg-[var(--surface)] p-3 text-sm text-[var(--muted)]"
              >
                GASTECH PLANT is not in the geofence list. Choose the
                skid&apos;s current location below.
              </p>
            ) : null}

            <form onSubmit={handleSubmit} className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label
                  htmlFor="register-skid-number"
                  className="grid gap-1.5 text-sm font-semibold"
                >
                  <span className="inline-flex items-center gap-1">
                    Skid number
                    <span aria-hidden="true" className="text-[var(--critical)]">
                      *
                    </span>
                  </span>
                  <input
                    id="register-skid-number"
                    name="skidNum"
                    required
                    maxLength={100}
                    autoComplete="off"
                    value={form.skidNum}
                    onChange={(event) => {
                      const skidNum = event.target.value;
                      updateForm({
                        skidNum,
                        ...(isSlugNumCustomized
                          ? {}
                          : { slugNum: suggestedSlugNumber(skidNum) }),
                      });
                    }}
                    disabled={!hasDraftHydrated || isPending}
                    className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)] disabled:opacity-60"
                    placeholder="Enter the skid number"
                  />
                </label>

                <label
                  htmlFor="register-skid-secondary-number"
                  className="grid gap-1.5 text-sm font-semibold"
                >
                  Secondary / slug number
                  <input
                    id="register-skid-secondary-number"
                    name="slugNum"
                    inputMode="numeric"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    title="Enter exactly 4 digits"
                    autoComplete="off"
                    value={form.slugNum}
                    onChange={(event) => {
                      setSlugNumCustomized(true);
                      updateForm({
                        slugNum: event.target.value
                          .replace(/[^0-9]/g, '')
                          .slice(0, 4),
                      });
                    }}
                    disabled={!hasDraftHydrated || isPending}
                    className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)] disabled:opacity-60"
                    placeholder="4 digits (optional)"
                  />
                </label>

                <label
                  htmlFor="register-skid-location"
                  className="grid gap-1.5 text-sm font-semibold"
                >
                  <span className="inline-flex items-center gap-1">
                    Current location
                    <span aria-hidden="true" className="text-[var(--critical)]">
                      *
                    </span>
                  </span>
                  <select
                    id="register-skid-location"
                    name="currentLoc"
                    required
                    value={form.currentLoc}
                    onChange={(event) =>
                      updateForm({ currentLoc: event.target.value })
                    }
                    disabled={locationDisabled}
                    className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)] disabled:opacity-60"
                  >
                    {!form.currentLoc ? (
                      <option value="" disabled>
                        Choose a geofence zone
                      </option>
                    ) : null}
                    {locations.map((location) => (
                      <option key={location} value={location}>
                        {location}
                      </option>
                    ))}
                  </select>
                </label>

                <label
                  htmlFor="register-skid-state"
                  className="grid gap-1.5 text-sm font-semibold"
                >
                  Initial state
                  <select
                    id="register-skid-state"
                    name="state"
                    value={form.state}
                    onChange={(event) => {
                      const selected = skidStateOptions.find(
                        (option) => option.value === event.target.value,
                      );
                      if (selected) updateForm({ state: selected.value });
                    }}
                    disabled={!hasDraftHydrated || isPending}
                    className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 text-sm font-normal text-[var(--fg)] disabled:opacity-60"
                  >
                    {skidStateOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex min-h-11 items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <input
                  type="checkbox"
                  name="isNew"
                  checked={form.isNew}
                  onChange={(event) =>
                    updateForm({ isNew: event.target.checked })
                  }
                  disabled={!hasDraftHydrated || isPending}
                  className="mt-0.5 size-4 accent-[var(--brand)]"
                />
                <span>
                  <span className="block text-sm font-semibold">
                    Mark as new
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--muted)]">
                    New loaded skids at the plant appear in Plant Status as new.
                  </span>
                </span>
              </label>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
                >
                  {error}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                <p className="text-xs text-[var(--muted)]">
                  Status starts as Available. Washing and maintenance are
                  managed later in Plant Status.
                </p>
                <PendingButton
                  pending={isPending}
                  pendingLabel="Registering..."
                  idleLabel="Register skid"
                  type="submit"
                  disabled={!hasDraftHydrated || isPending || locationDisabled}
                  className="min-h-11 rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-bold text-[var(--brand-foreground)] shadow-sm"
                />
              </div>
            </form>
          </section>

          <SkidInventoryManager
            locations={locations}
            refreshVersion={inventoryRefreshVersion}
          />
        </>
      ) : null}
    </div>
  );
}
