import { FleetTrackingView } from './FleetTrackingView';

export default function TrackingPage() {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1600px]">
        <header className="mb-4 sm:mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Fleet monitoring
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Fleet tracking
          </h1>
          <p className="mt-1.5 hidden max-w-2xl text-sm text-[var(--muted)] sm:block">
            Find trucks and skids by asset number or location, and monitor where
            the fleet is right now.
          </p>
        </header>

        <FleetTrackingView />
      </div>
    </main>
  );
}
