import Link from 'next/link';
import { ArrowRight, ClipboardList, Factory, Plus, Truck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';

export default function HomePage() {
  return (
    <AppShell activeSection="home">
      <main className="min-h-screen px-4 py-6 text-[var(--fg)] sm:px-8 sm:py-10">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-5 2xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
            <section className="relative isolate overflow-hidden rounded-[2rem] bg-[var(--brand)] px-6 py-8 text-[var(--brand-foreground)] shadow-xl shadow-[color-mix(in_srgb,var(--brand)_18%,transparent)] sm:px-10 sm:py-12">
              <div
                aria-hidden="true"
                className="absolute -right-20 -top-24 -z-10 size-80 rounded-full border-[36px] border-white/10"
              />
              <div
                aria-hidden="true"
                className="absolute -bottom-36 right-28 -z-10 size-72 rounded-full bg-white/5"
              />
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em]">
                <span className="size-1.5 rounded-full bg-emerald-200" />
                Fleet operations
              </span>
              <h1 className="mt-6 max-w-xl text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
                Movement management
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-6 text-white/80 sm:text-base">
                Create dispatches and returns, monitor active trips, and review
                vehicle history.
              </p>
              <Link
                href="/movements"
                className="mt-8 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[var(--brand)] shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--brand)]"
              >
                Open movements
                <ArrowRight aria-hidden="true" size={17} />
              </Link>
            </section>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <Link
                href="/plant-status"
                className="group flex min-h-36 items-center justify-between gap-4 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--brand)]/50 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-6"
              >
                <span className="flex items-center gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
                    <Factory aria-hidden="true" size={22} />
                  </span>
                  <span>
                    <span className="block text-lg font-bold tracking-tight">
                      Plant status
                    </span>
                    <span className="mt-1 block text-sm text-[var(--muted)]">
                      Update assets and prepare the daily report
                    </span>
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  size={19}
                  className="shrink-0 text-[var(--muted)] transition-transform group-hover:translate-x-1 group-hover:text-[var(--brand)]"
                />
              </Link>

              <Link
                href="/movements?view=active"
                className="group flex min-h-36 items-center justify-between gap-4 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--brand)]/50 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-6"
              >
                <span className="flex items-center gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
                    <ClipboardList aria-hidden="true" size={22} />
                  </span>
                  <span>
                    <span className="block text-lg font-bold tracking-tight">
                      Movements
                    </span>
                    <span className="mt-1 block text-sm text-[var(--muted)]">
                      Active trips and vehicle history
                    </span>
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  size={19}
                  className="shrink-0 text-[var(--muted)] transition-transform group-hover:translate-x-1 group-hover:text-[var(--brand)]"
                />
              </Link>

              <Link
                href="/movements/new"
                className="group flex min-h-36 items-center justify-between gap-4 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--accent)]/50 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-6"
              >
                <span className="flex items-center gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <Plus aria-hidden="true" size={23} strokeWidth={2.5} />
                  </span>
                  <span>
                    <span className="block text-lg font-bold tracking-tight">
                      New movement
                    </span>
                    <span className="mt-1 block text-sm text-[var(--muted)]">
                      Start a dispatch or return to plant
                    </span>
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  size={19}
                  className="shrink-0 text-[var(--muted)] transition-transform group-hover:translate-x-1 group-hover:text-[var(--accent)]"
                />
              </Link>
            </div>
          </div>

          <footer className="mt-8 flex items-center gap-2 px-1 text-xs font-medium text-[var(--muted)]">
            <Truck aria-hidden="true" size={15} />
            <span>Dispatches · Returns · Vehicle history</span>
          </footer>
        </div>
      </main>
    </AppShell>
  );
}
