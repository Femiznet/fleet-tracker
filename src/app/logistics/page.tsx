import { LogisticsModule } from '@/components/modules/logistics/LogisticsModule';
import { PageShell } from '@/components/layouts/PageShell';
import { SafeModule } from '@/components/ui/safe-module';
import {
  submitLogisticsAction,
  listLogisticsOptionsAction,
  listLogisticsWaybillsAction,
} from '@/actions/cng-operations';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

export default async function LogisticsPage() {
  await requireAuthenticatedUser();

  return (
    <PageShell
      eyebrow="CNG workflow"
      title="Logistics"
      description="Complete shipment details, assign resources, and hand waybills to ERP."
    >
      <SafeModule
        fallback={
          <div
            role="alert"
            className="rounded-lg border border-[var(--critical)]/30 bg-[var(--critical)]/5 p-4 text-sm text-[var(--muted)]"
          >
            The Logistics section could not be displayed.
          </div>
        }
      >
        <LogisticsModule
          submitAction={submitLogisticsAction}
          optionsAction={listLogisticsOptionsAction}
          waybillsAction={listLogisticsWaybillsAction}
        />
      </SafeModule>
    </PageShell>
  );
}
