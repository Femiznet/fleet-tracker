import { OperationsForm } from '@/components/modules/operations/OperationsForm';
import { createOperationsRecordAction } from '@/actions/cng-operations';
import {
  listOperationsOptions,
  listPendingOperationsWaybills,
} from '@/lib/cng-operations/queries';
import type {
  OperationsOptions,
  OperationsReceipt,
} from '@/lib/cng-operations/ui-types';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

export default async function OperationsPage() {
  await requireAuthenticatedUser();
  let options: OperationsOptions = { skids: [], dispensers: [] };
  let pendingWaybills: OperationsReceipt[] = [];
  let optionsError: string | null = null;

  try {
    [options, pendingWaybills] = await Promise.all([
      listOperationsOptions(),
      listPendingOperationsWaybills(),
    ]);
  } catch {
    optionsError =
      'Operations data is unavailable. Check that the database schema is initialized.';
  }

  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6 print:px-0 print:py-0">
      <div className="mx-auto w-full max-w-[1200px]">
        <header className="mb-5 print:hidden">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--brand)]">
            CNG workflow
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Operations</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--muted)]">
            Record skid filling measurements and create an Operations waybill.
          </p>
        </header>

        <OperationsForm
          options={options}
          pendingWaybills={pendingWaybills}
          optionsError={optionsError}
          createAction={createOperationsRecordAction}
        />
      </div>
    </main>
  );
}
