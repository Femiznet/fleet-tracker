import Link from 'next/link';
import { ArrowLeft, CircleHelp } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="grid min-h-[60dvh] place-items-center px-4 py-12 text-[var(--fg)]">
      <section className="w-full max-w-lg rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 text-center shadow-sm sm:p-8">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
          <CircleHelp aria-hidden="true" size={28} />
        </span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
          Page not found
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          We can’t find that page
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          The address may be outdated, or the page may have moved.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-bold text-[var(--brand-foreground)] transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <ArrowLeft aria-hidden="true" size={16} />
          Back to dashboard
        </Link>
      </section>
    </main>
  );
}
