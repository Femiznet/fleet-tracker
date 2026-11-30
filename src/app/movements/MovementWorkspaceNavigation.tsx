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
      className="mb-6 inline-flex max-w-full flex-wrap rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-sm"
    >
      {navigationItems.map((item) => {
        const Icon = item.icon;
        const isActive = item.id === activeSection;

        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={isActive ? 'page' : undefined}
            className={`inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
              isActive
                ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-sm'
                : 'text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]'
            }`}
          >
            <Icon aria-hidden="true" size={16} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
