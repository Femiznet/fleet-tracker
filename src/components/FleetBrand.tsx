import Link from 'next/link';
import { Truck } from 'lucide-react';

export function FleetBrand({
  compact = false,
  onNavigate,
}: {
  compact?: boolean;
  onNavigate?: (href: string) => void;
}) {
  return (
    <Link
      href="/"
      onClick={() => onNavigate?.('/')}
      aria-label="Fleet Tracker home"
      className={`inline-flex shrink-0 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
        compact ? 'justify-center' : 'gap-3'
      }`}
    >
      <span className="grid size-11 place-items-center rounded-2xl bg-[var(--brand)] text-[var(--brand-foreground)] shadow-md shadow-[color-mix(in_srgb,var(--brand)_18%,transparent)]">
        <Truck aria-hidden="true" size={21} strokeWidth={2.2} />
      </span>
      <span className={compact ? 'sr-only' : undefined}>
        <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--muted)]">
          Gastech operations
        </span>
        <span className="block text-sm font-bold tracking-tight text-[var(--fg)]">
          Fleet Tracker
        </span>
      </span>
    </Link>
  );
}
