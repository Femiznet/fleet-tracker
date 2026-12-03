import { Suspense } from 'react';
import { connection } from 'next/server';
import { AlertCircle, Users } from 'lucide-react';
import { listCustomersAction } from '@/actions/customers';
import { getCurrentUser, isAdminEmail } from '@/lib/supabase/auth';
import { CustomerDispatchSettings } from './CustomerDispatchSettings';

export default function CustomersPage() {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1200px]">
        <header className="mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Settings
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-4xl">
            <Users aria-hidden="true" size={26} className="shrink-0" />
            Customers
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
            Choose whether dispatch messages for each customer are created
            automatically or held for manual review.
          </p>
        </header>

        <Suspense
          fallback={
            <section
              aria-live="polite"
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)] shadow-sm"
            >
              Loading customer settings…
            </section>
          }
        >
          <CustomerSettingsContent />
        </Suspense>
      </div>
    </main>
  );
}

async function CustomerSettingsContent() {
  await connection();

  const [customersResult, user] = await Promise.all([
    listCustomersAction(),
    getCurrentUser(),
  ]);
  const canSetAutomatic = isAdminEmail(user?.email);

  return (
    <>
      {!customersResult.success ? (
        <section
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-[var(--critical)]/40 bg-[var(--card)] p-5 text-sm shadow-md"
        >
          <AlertCircle
            aria-hidden="true"
            size={19}
            className="mt-0.5 shrink-0 text-[var(--critical)]"
          />
          <div>
            <h2 className="font-bold">Customers could not be loaded</h2>
            <p className="mt-1 text-[var(--muted)]">
              {customersResult.error.error}
            </p>
          </div>
        </section>
      ) : customersResult.data.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm">
          <h2 className="text-lg font-bold">No customers found</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Customers must be added to the fleet before their dispatch mode can
            be configured.
          </p>
        </section>
      ) : (
        <CustomerDispatchSettings
          customers={customersResult.data.map((customer) => ({
            id: customer.id,
            name: customer.name,
            geofenceName: customer.geofenceName,
            isActive: customer.isActive,
            whatsappDispatchMode: customer.whatsappDispatchMode,
          }))}
          canSetAutomatic={canSetAutomatic}
        />
      )}
    </>
  );
}
