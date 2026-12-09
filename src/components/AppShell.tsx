'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ClipboardList,
  ClipboardCheck,
  Bot,
  Factory,
  Gauge as GaugeIcon,
  Truck as TruckIcon,
  Gauge,
  Home as HomeIcon,
  LogOut,
  MapPinned,
  MessageSquareText,
  MoreHorizontal,
  PackagePlus,
  Settings2,
  Users,
} from 'lucide-react';
import { FleetBrand } from './FleetBrand';
import { NotificationCenter } from './NotificationCenter';
import { signOutAction } from '@/actions/auth';

const navigationItems = [
  { id: 'home', label: 'Home', href: '/', icon: HomeIcon },
  {
    id: 'movements',
    label: 'Movements',
    href: '/movements',
    icon: ClipboardList,
  },
  {
    id: 'operations',
    label: 'Operations',
    href: '/operations',
    icon: Gauge,
  },
  {
    id: 'logistics',
    label: 'Logistics',
    href: '/logistics',
    icon: TruckIcon,
  },
  {
    id: 'tracking',
    label: 'Fleet tracking',
    href: '/tracking',
    icon: MapPinned,
  },
  {
    id: 'registration',
    label: 'Registration',
    href: '/register',
    icon: PackagePlus,
  },
  {
    id: 'customers',
    label: 'Customers',
    href: '/customers',
    icon: Users,
  },
  {
    id: 'customer-updates',
    label: 'Customer updates',
    href: '/customer-updates',
    icon: GaugeIcon,
  },
  {
    id: 'plant-status',
    label: 'Plant status',
    href: '/plant-status',
    icon: Factory,
  },
  {
    id: 'yard-audit',
    label: 'Yard audit',
    href: '/yard-audit',
    icon: ClipboardCheck,
  },
  {
    id: 'dispatch-review',
    label: 'Message review',
    href: '/messages',
    icon: MessageSquareText,
  },
  {
    id: 'cron-settings',
    label: 'Cron controls',
    href: '/admin/cron',
    icon: Settings2,
  },
  {
    id: 'ai-settings',
    label: 'AI setup',
    href: '/admin/ai',
    icon: Bot,
  },
] as const;

type ActiveSection = (typeof navigationItems)[number]['id'];
const mobileNavigationItems = [
  navigationItems[0],
  navigationItems[1],
  navigationItems[3],
  navigationItems[4],
  navigationItems[7],
] as const;
const moreNavigationItems = [
  navigationItems[2],
  navigationItems[5],
  navigationItems[6],
  navigationItems[8],
  navigationItems[9],
  navigationItems[10],
  navigationItems[11],
  navigationItems[12],
] as const;

function PrimaryNavigation({
  activeSection,
  onNavigate,
}: {
  activeSection: ActiveSection | undefined;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Primary navigation" className="grid gap-1">
      {navigationItems.map((item) => {
        const Icon = item.icon;
        const isActive = item.id === activeSection;

        return (
          <Link
            key={item.id}
            href={item.href}
            prefetch={false}
            aria-current={isActive ? 'page' : undefined}
            onClick={onNavigate}
            className={`flex min-h-11 min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
              isActive
                ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]'
            }`}
          >
            <Icon aria-hidden="true" className="shrink-0" size={18} />
            <span className="min-w-0 truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function MobileNavigation({
  activeSection,
}: {
  activeSection: ActiveSection | undefined;
}) {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const isMoreActive = moreNavigationItems.some(
    (item) => item.id === activeSection,
  );

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[var(--border)] bg-[var(--card)]/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(23_42_58/0.08)] backdrop-blur md:hidden print:hidden"
    >
      {mobileNavigationItems.map((item) => {
        const Icon = item.icon;
        const isActive = item.id === activeSection;

        return (
          <Link
            key={item.id}
            href={item.href}
            prefetch={false}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] ${
              isActive ? 'text-[var(--brand)]' : 'text-[var(--muted)]'
            }`}
          >
            <Icon aria-hidden="true" size={19} />
            <span>
              {item.label === 'Fleet tracking' ? 'Tracking' : item.label}
            </span>
          </Link>
        );
      })}

      <div className="relative flex min-w-0 items-center justify-center">
        {isMoreOpen ? (
          <nav
            aria-label="More navigation"
            className="absolute bottom-full right-2 mb-2 grid w-56 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xl"
          >
            {moreNavigationItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeSection;

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  prefetch={false}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setIsMoreOpen(false)}
                  className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold ${
                    isActive
                      ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
                      : 'text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]'
                  }`}
                >
                  <Icon aria-hidden="true" size={18} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        ) : null}
        <button
          type="button"
          aria-expanded={isMoreOpen}
          aria-label="More navigation"
          onClick={() => setIsMoreOpen((open) => !open)}
          className={`flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] ${
            isMoreActive ? 'text-[var(--brand)]' : 'text-[var(--muted)]'
          }`}
        >
          <MoreHorizontal aria-hidden="true" size={19} />
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAuthPage =
    pathname === '/login' ||
    pathname === '/set-password' ||
    pathname.startsWith('/auth/');
  const activeSection = navigationItems.find(
    (item) =>
      pathname === item.href ||
      (item.href !== '/' && pathname.startsWith(`${item.href}/`)),
  )?.id;

  if (isAuthPage) return <>{children}</>;

  return (
    <div className="min-h-screen w-full min-w-0 max-w-full overflow-x-clip md:flex">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 min-w-0 flex-col border-r border-[var(--border)] bg-[var(--card)] p-3 md:flex print:hidden">
        <FleetBrand />
        <div className="mt-8">
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
            Workspace
          </p>
          <PrimaryNavigation activeSection={activeSection} />
        </div>
        <p className="mt-auto border-t border-[var(--border)] px-3 pt-4 text-xs font-medium text-[var(--muted)]">
          Fleet operations
        </p>
        <form action={signOutAction} className="mt-3">
          <button
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--bg)] hover:text-[var(--fg)]"
            type="submit"
          >
            <LogOut aria-hidden="true" size={18} />
            Sign out
          </button>
        </form>
      </aside>

      <div className="w-full min-w-0 max-w-full flex-1 overflow-x-clip md:ml-64 md:w-[calc(100%-16rem)] print:ml-0 print:w-full print:overflow-visible">
        <header className="sticky top-0 z-40 flex min-h-14 w-full min-w-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/95 px-3 py-2 shadow-sm backdrop-blur sm:px-6 md:justify-end print:hidden">
          <div className="min-w-0 flex-1 md:hidden">
            <FleetBrand />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <NotificationCenter />
            <form action={signOutAction} className="md:hidden">
              <button
                aria-label="Sign out"
                className="grid size-11 place-items-center rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--muted)] shadow-sm hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                type="submit"
              >
                <LogOut aria-hidden="true" size={18} />
              </button>
            </form>
          </div>
        </header>
        <div className="w-full min-w-0 max-w-full pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0 print:pb-0">
          {children}
        </div>
      </div>
      <MobileNavigation key={pathname} activeSection={activeSection} />
    </div>
  );
}
