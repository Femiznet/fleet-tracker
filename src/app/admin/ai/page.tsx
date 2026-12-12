import { connection } from 'next/server';
import { listAiConfigurations } from '@fleet/ai';
import { db } from '@fleet/database';
import { AiConfigurationController } from './AiConfigurationController';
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

  const result = await listAiConfigurations({ db });
  if (!result.success) {
    const { code, message, operation, requestId } = result.error;
    throw new Error(
      `${message} (${operation}, ${code}, reference ${requestId})`,
    );
  }

  return <AiConfigurationController initialConfigurations={result.data} />;
}
