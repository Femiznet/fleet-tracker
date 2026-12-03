import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  ClipboardCheck,
  Factory,
  History,
  Plus,
} from 'lucide-react';

export default function HomePage() {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1600px]">
        <header className="mb-4 sm:mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            Fleet Tracker
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Operations dashboard
          </h1>
          <p className="mt-2 hidden max-w-2xl text-sm text-[var(--muted)] sm:block sm:text-base">
            Manage movement workflows and plant operations from one workspace.
          </p>
        </header>

        <section
          aria-label="Operations areas"
          className="grid gap-4 lg:grid-cols-3"
        >
          <article className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
                <Activity aria-hidden="true" size={22} />
              </span>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Movements</h2>
                <p className="mt-1.5 max-w-xl text-sm leading-6 text-[var(--muted)]">
                  Monitor active trips, review vehicle history, and create
                  dispatches or returns.
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/movements"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-bold text-[var(--brand-foreground)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                Open movements
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
              <Link
                href="/movements?view=history"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-semibold text-[var(--fg)] transition hover:border-[var(--brand)]/50 hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <History aria-hidden="true" size={16} />
                History
              </Link>
              <Link
                href="/movements/new"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-semibold text-[var(--fg)] transition hover:border-[var(--brand)]/50 hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <Plus aria-hidden="true" size={17} />
                New movement
              </Link>
            </div>
          </article>

          <article className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
                <Factory aria-hidden="true" size={22} />
              </span>
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  Plant status
                </h2>
                <p className="mt-1.5 max-w-xl text-sm leading-6 text-[var(--muted)]">
                  Update assets, check the current plant status, and prepare the
                  WhatsApp report.
                </p>
              </div>
            </div>

            <div className="mt-4">
              <Link
                href="/plant-status"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-bold text-[var(--brand-foreground)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                Open plant status
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
            </div>
          </article>

          <article className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
                <ClipboardCheck aria-hidden="true" size={22} />
              </span>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Yard audit</h2>
                <p className="mt-1.5 max-w-xl text-sm leading-6 text-[var(--muted)]">
                  Reset uncertain skid locations and confirm what is physically
                  in the plant.
                </p>
              </div>
            </div>

            <div className="mt-4">
              <Link
                href="/yard-audit"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-bold text-[var(--brand-foreground)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                Open yard audit
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
            </div>
          </article>
        </section>
      </div>
    </main>
  );
}
