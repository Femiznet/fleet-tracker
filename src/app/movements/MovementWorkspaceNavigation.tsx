import Link from 'next/link';
import { Activity, History, Plus } from 'lucide-react';

const navigationItems = [
  {
    id: 'active',
    label: 'Active',
    href: '/movements?view=active',
    icon: Activity,
  },
  {
    id: 'history',
    label: 'History',
    href: '/movements?view=history',
    icon: History,
  },
  {
    id: 'new',
    label: 'New movement',
    href: '/movements/new',
    icon: Plus,
  },
] as const;

type MovementWorkspaceSection = (typeof navigationItems)[number]['id'];

export function MovementWorkspaceNavigation({
  activeSection,
}: {
  activeSection: MovementWorkspaceSection;
}) {
  return (
    <nav
      aria-label="Movement workspace"
      className="sticky top-14 z-30 mb-4 grid w-full grid-cols-3 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--card)]/95 p-1.5 shadow-sm backdrop-blur sm:inline-flex sm:w-fit sm:gap-0"
    >
      {navigationItems.map((item) => {
        const Icon = item.icon;
        const isActive = item.id === activeSection;

        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={isActive ? 'page' : undefined}
            className={`inline-flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-center text-[11px] font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:min-h-10 sm:flex-row sm:gap-2 sm:whitespace-nowrap sm:px-4 sm:py-0 sm:text-sm ${
              isActive
                ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-sm'
                : 'text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]'
            }`}
          >
            <Icon aria-hidden="true" size={16} className="shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
