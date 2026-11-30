import { Suspense } from 'react';
import { listSkidRegistrationLocationsAction } from '@/actions/skids';
import { RegistrationPageClient } from './RegistrationPageClient';

async function SkidRegistrationContent() {
  const locationResult = await listSkidRegistrationLocationsAction();

  return (
    <RegistrationPageClient
      locations={locationResult.success ? locationResult.data : []}
      locationsError={
        locationResult.success ? null : locationResult.error.error
      }
    />
  );
}

function RegistrationLoading() {
  return (
    <section
      aria-label="Loading skid registration"
      className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--muted)] shadow-sm"
    >
      Loading geofence locations and registration form…
    </section>
  );
}

export default function RegistrationPage() {
  return (
    <main className="min-h-screen px-4 py-6 text-[var(--fg)] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Fleet setup
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Registration
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--muted)]">
            Add fleet records and choose where registration should begin.
          </p>
        </header>

        <Suspense fallback={<RegistrationLoading />}>
          <SkidRegistrationContent />
        </Suspense>
      </div>
    </main>
  );
}
