import { connection } from 'next/server';
import { CronJobsPanel } from './CronJobsPanel';
import { listCronJobSettings } from '@/lib/cron/settings';
import { getCurrentUser, isAdminEmail } from '@/lib/supabase/auth';

export const instant = false;

export default async function CronSettingsPage() {
  await connection();
  const user = await getCurrentUser();
  if (!user || !isAdminEmail(user.email)) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-8 sm:px-8">
        <h1 className="text-3xl font-bold">Administrator access required</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Configure your invited account in the server-side ADMIN_EMAILS
          environment variable to manage cron jobs.
        </p>
      </main>
    );
  }

  const settings = await listCronJobSettings();

  return (
    <main className="min-h-screen px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Operations settings
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">
            Cron job controls
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            The next scheduled request checks the saved setting. Turning a job
            off does not cancel a run already in progress.
          </p>
        </header>
        <CronJobsPanel initialSettings={settings} />
      </div>
    </main>
  );
}
