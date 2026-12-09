import { LogisticsModule } from '@/components/modules/logistics/LogisticsModule';
import { PageShell } from '@/components/layouts/PageShell';
import { SafeModule } from '@/components/ui/safe-module';
import { submitLogisticsAction, listLogisticsPageDataAction } from '@/actions/cng-operations';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

export default async function LogisticsPage() {
  await requireAuthenticatedUser();
  const result = await listLogisticsPageDataAction();

  return (
    <PageShell
      eyebrow="CNG workflow"
      title="Logistics"
      description="Complete shipment details, assign resources, and hand waybills to ERP."
    >
      <SafeModule
        fallback={
          <div role="alert" className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4 text-sm text-[var(--muted)]">
            The Logistics section could not be displayed.
          </div>
        }
      >
        <LogisticsModule
          initialOptions={result.success ? result.data.options : { drivers: [], trucks: [], motormates: [] }}
          initialWaybills={result.success ? result.data.waybills : []}
          initialError={result.success ? null : result.error.error}
          submitAction={submitLogisticsAction}
          listAction={listLogisticsPageDataAction}
        />
      </SafeModule>
    </PageShell>
  );
}
