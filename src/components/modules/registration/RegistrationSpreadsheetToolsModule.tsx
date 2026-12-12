'use client';

import { useState, type FormEvent } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/lib/toasts';
import { PendingButton } from '@/components/ui/pending-button';

export type RegistrationSpreadsheetKind =
  'drivers' | 'motormates' | 'assignments';

type ImportIssue = { row: number; column: string; message: string };

export function RegistrationSpreadsheetToolsModule({
  kind,
}: {
  kind: RegistrationSpreadsheetKind;
}) {
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [file, setFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ImportIssue[]>([]);

  const label =
    kind === 'drivers'
      ? 'drivers'
      : kind === 'motormates'
        ? 'motormates'
        : 'truck assignments';

  function downloadUrl(operation: 'template' | 'export') {
    const params = new URLSearchParams({ kind, operation, format });
    return `/api/registration/spreadsheets?${params.toString()}`;
  }

  async function handleImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIssues([]);
    if (!file) {
      setError('Choose an .xlsx or .csv spreadsheet file.');
      return;
    }

    setIsImporting(true);
    try {
      const body = new FormData();
      body.append('kind', kind);
      body.append('file', file);
      const response = await fetch('/api/registration/spreadsheets', {
        method: 'POST',
        body,
      });
      const payload: unknown = await response.json();
      if (typeof payload !== 'object' || payload === null) {
        throw new Error('The import service returned an invalid response.');
      }

      const record = payload as {
        error?: unknown;
        createdCount?: unknown;
        skippedCount?: unknown;
        errors?: unknown;
      };
      const rowIssues = Array.isArray(record.errors)
        ? record.errors.filter(
            (item): item is ImportIssue =>
              typeof item === 'object' &&
              item !== null &&
              typeof (item as ImportIssue).row === 'number' &&
              typeof (item as ImportIssue).column === 'string' &&
              typeof (item as ImportIssue).message === 'string',
          )
        : [];
      setIssues(rowIssues);

      if (!response.ok) {
        setError(
          typeof record.error === 'string' ? record.error : 'Import failed.',
        );
        return;
      }

      const createdCount =
        typeof record.createdCount === 'number' ? record.createdCount : 0;
      const skippedCount =
        typeof record.skippedCount === 'number' ? record.skippedCount : 0;
      showToast(
        skippedCount > 0 ? 'error' : 'success',
        `Imported ${createdCount} ${label}. Skipped ${skippedCount} row${skippedCount === 1 ? '' : 's'}.`,
      );
      setFile(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Failed to import the spreadsheet.',
      );
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]">
          <FileSpreadsheet aria-hidden="true" size={19} />
        </span>
        <div>
          <h2 className="font-bold">Spreadsheet tools</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Import or export {label} as Excel or CSV.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm font-semibold">
          Format
          <select
            value={format}
            onChange={(event) =>
              setFormat(event.target.value === 'csv' ? 'csv' : 'xlsx')
            }
            className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 font-normal"
          >
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="csv">CSV (.csv)</option>
          </select>
        </label>

        <a
          href={downloadUrl('template')}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold"
        >
          <Download aria-hidden="true" size={16} /> Download template
        </a>
        <a
          href={downloadUrl('export')}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--brand)] px-3 text-sm font-bold text-[var(--brand-foreground)]"
        >
          <Download aria-hidden="true" size={16} /> Export {label}
        </a>
      </div>

      <form
        onSubmit={handleImport}
        className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
      >
        <label className="grid gap-1.5 text-sm font-semibold">
          Spreadsheet file
          <input
            type="file"
            accept=".xlsx,.csv"
            disabled={isImporting}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError(null);
              setIssues([]);
            }}
            className="block min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] p-2 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-[var(--brand-soft)] file:px-3 file:py-1.5 file:font-semibold file:text-[var(--brand)]"
          />
        </label>
        <PendingButton
          pending={isImporting}
          pendingLabel="Importing..."
          idleLabel={
            <>
              <Upload aria-hidden="true" size={16} />
              Import file
            </>
          }
          type="submit"
          disabled={!file}
          className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm font-bold"
        />
      </form>

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-3 text-sm text-[var(--critical)]"
        >
          {error}
        </p>
      ) : null}

      {issues.length > 0 ? (
        <ul className="mt-4 max-h-48 overflow-auto rounded-lg border border-[var(--border)]">
          {issues.map((issue, index) => (
            <li
              key={`${issue.row}-${issue.column}-${index}`}
              className="border-b border-[var(--border)] px-3 py-2 text-sm last:border-b-0"
            >
              Row {issue.row} · {issue.column}: {issue.message}
            </li>
          ))}
        </ul>
      ) : null}

      {isImporting ? <Skeleton className="mt-4 h-11 w-full" /> : null}
    </section>
  );
}
