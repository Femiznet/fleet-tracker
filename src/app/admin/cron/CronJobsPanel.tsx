'use client';

import { useState, useTransition } from 'react';
import {
  seedTrucksAction,
  setCronJobEnabledAction,
  type CronJobSetting,
} from '@/actions/admin/cron-jobs';

const labels = {
  'sync-locations': {
    title: 'Truck location sync',
    description:
      'Fetches current HCL Tracker locations and updates registered trucks.',
  },
  'process-messages': {
    title: 'Process incoming messages',
    description:
      'Parses pending Green API messages. Leave disabled until this workflow is in use.',
  },
} as const;

export function CronJobsPanel({
  initialSettings,
}: {
  initialSettings: CronJobSetting[];
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [message, setMessage] = useState('');
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggleJob(setting: CronJobSetting) {
    setMessage('');
    setPendingAction(`job-${setting.name}`);
    startTransition(async () => {
      const result = await setCronJobEnabledAction({
        name: setting.name,
        enabled: !setting.enabled,
      });

      if (!result.success) {
        setPendingAction(null);
        setMessage(result.error.error);
        return;
      }

      setSettings((current) =>
        current.map((item) =>
          item.name === setting.name ? result.data : item,
        ),
      );
      setPendingAction(null);
    });
  }

  function seedTrucks() {
    setMessage('');
    setPendingAction('seed-trucks');
    startTransition(async () => {
      const result = await seedTrucksAction();
      setPendingAction(null);
      setMessage(
        result.success
          ? `Truck seeding completed. Added ${result.data} new truck${result.data === 1 ? '' : 's'}.`
          : result.error.error,
      );
    });
  }

  return (
    <div className="grid gap-5">
      {settings.map((setting) => {
        const label = labels[setting.name];

        return (
          <section
            key={setting.name}
            className="flex flex-col gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <h2 className="text-lg font-bold">{label.title}</h2>
              <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
                {label.description}
              </p>
            </div>
            <button
              aria-pressed={setting.enabled}
              className={`min-h-11 shrink-0 rounded-xl px-4 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60 ${
                setting.enabled
                  ? 'bg-[var(--success)] text-white'
                  : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]'
              }`}
              disabled={isPending && pendingAction === `job-${setting.name}`}
              onClick={() => toggleJob(setting)}
              type="button"
            >
              {isPending && pendingAction === `job-${setting.name}`
                ? 'Updating…'
                : setting.enabled
                  ? 'Enabled - turn off'
                  : 'Disabled - turn on'}
            </button>
          </section>
        );
      })}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="text-lg font-bold">Seed trucks</h2>
        <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
          Fetches the HCL Tracker vehicle feed and inserts trucks that are not
          registered yet. Existing truck numbers are left unchanged.
        </p>
        <button
          className="mt-4 min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-[var(--brand-foreground)] disabled:opacity-60"
          disabled={isPending && pendingAction === 'seed-trucks'}
          onClick={seedTrucks}
          type="button"
        >
          {isPending && pendingAction === 'seed-trucks'
            ? 'Working...'
            : 'Seed trucks now'}
        </button>
      </section>

      {message ? (
        <p aria-live="polite" className="text-sm text-[var(--muted)]">
          {message}
        </p>
      ) : null}
    </div>
  );
}
