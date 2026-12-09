import { listCustomerUpdatesAction, markCustomerUpdatesViewedAction } from '@/actions/customer-updates';
import { PageShell } from '@/components/layouts/PageShell';
import { SafeModule } from '@/components/ui/safe-module';
import { CustomerUpdatesModule } from '@/components/modules/customer-updates/CustomerUpdatesModule';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

export default async function CustomerUpdatesPage() {
  await requireAuthenticatedUser();
  const result = await listCustomerUpdatesAction();

  return (
    <PageShell
      eyebrow="Customer operations"
      title="Customer updates"
      description="Latest pressure, flow, assets, and estimated remaining usage by customer."
    >
      <SafeModule
        fallback={
          <div role="alert" className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4 text-sm text-[var(--muted)]">
            Customer updates could not be displayed.
          </div>
        }
      >
        <CustomerUpdatesModule
          initialData={result.success ? result.data : { customers: [], updateCount: 0 }}
          initialError={result.success ? null : result.error.error}
          listAction={listCustomerUpdatesAction}
          markViewedAction={markCustomerUpdatesViewedAction}
        />
      </SafeModule>
    </PageShell>
  );
}
