import { FleetTrackingView } from './FleetTrackingView';

export default function TrackingPage() {
  return (
    <main className="min-h-screen px-4 py-6 text-[var(--fg)] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Fleet monitoring
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Fleet tracking
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--muted)]">
            Find trucks and skids by asset number or location, and monitor
            where the fleet is right now.
          </p>
        </header>

        <FleetTrackingView />
      </div>
    </main>
  );
}
