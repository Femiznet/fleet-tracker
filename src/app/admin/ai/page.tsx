import { connection } from 'next/server';
import { AiConfigurationPanel } from '@fleet/ai/components';
import {
  deleteAiConfigurationForPage,
  swapAiConfigurationPriorityForPage,
  testAiConfigurationForPage,
  upsertAiConfigurationForPage,
} from '@/actions/admin/ai-configuration';
import { listAiConfigurationDtos } from '@/lib/ai-configuration/ai-configuration-store';
import { getCurrentUser, isAdminEmail } from '@/lib/supabase/auth';

export default async function AiSettingsPage() {
  await connection();
  const user = await getCurrentUser();
  if (!user || !isAdminEmail(user.email)) {
    return (
      <main className="mx-auto max-w-4xl px-3 py-3 sm:px-8 sm:py-6">
        <h1 className="text-3xl font-bold">Administrator access required</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Configure your invited account in the server-side ADMIN_EMAILS
          environment variable to manage AI configurations.
        </p>
      </main>
    );
  }

  const configurations = await listAiConfigurationDtos();

  return (
    <main className="px-3 py-3 sm:px-8 sm:py-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Operations settings
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">AI setup</h1>
          <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
            Manage provider credentials and connection settings. API keys are
            encrypted before they are stored.
          </p>
        </header>
<AiConfigurationPanel
initialConfigurations={configurations}
actions={{
  upsert: upsertAiConfigurationForPage,
  delete: deleteAiConfigurationForPage,
  swapPriority: swapAiConfigurationPriorityForPage,
  test: testAiConfigurationForPage,
}}
        />
      </div>
    </main>
  );
}
