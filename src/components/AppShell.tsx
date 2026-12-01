'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ClipboardList,
  Factory,
  Home as HomeIcon,
  LogOut,
  MapPinned,
  Menu,
  PackagePlus,
  Settings2,
  X,
} from 'lucide-react';
import { FleetBrand } from './FleetBrand';
import { signOutAction } from '@/actions/auth';

const navigationItems = [
  { id: 'home', label: 'Home', href: '/', icon: HomeIcon },
  { id: 'movements', label: 'Movements', href: '/movements', icon: ClipboardList },
  { id: 'tracking', label: 'Fleet tracking', href: '/tracking', icon: MapPinned },
  { id: 'registration', label: 'Registration', href: '/register', icon: PackagePlus },
  { id: 'plant-status', label: 'Plant status', href: '/plant-status', icon: Factory },
  { id: 'cron-settings', label: 'Cron controls', href: '/admin/cron', icon: Settings2 },
] as const;

type ActiveSection = (typeof navigationItems)[number]['id'];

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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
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
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 min-w-0 flex-col border-r border-[var(--border)] bg-[var(--card)] p-3 md:flex">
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
          <button className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--bg)] hover:text-[var(--fg)]" type="submit">
            <LogOut aria-hidden="true" size={18} />
            Sign out
          </button>
        </form>
      </aside>

      <div className="w-full min-w-0 max-w-full flex-1 overflow-x-clip md:ml-64 md:w-[calc(100%-16rem)]">
        <header className="sticky top-0 z-40 flex min-h-16 w-full min-w-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 sm:gap-4 sm:px-6 md:hidden">
          <div className="min-w-0 flex-1 overflow-hidden">
            <FleetBrand />
          </div>
          <button
            type="button"
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-primary-navigation"
            onClick={() => setIsMobileMenuOpen((open) => !open)}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-semibold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            {isMobileMenuOpen ? <X aria-hidden="true" size={18} /> : <Menu aria-hidden="true" size={18} />}
            <span>{isMobileMenuOpen ? 'Close' : 'Menu'}</span>
          </button>
          {isMobileMenuOpen ? (
            <div
              id="mobile-primary-navigation"
              className="absolute left-3 right-3 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-auto max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xl"
            >
              <PrimaryNavigation
                activeSection={activeSection}
                onNavigate={() => setIsMobileMenuOpen(false)}
              />
              <form action={signOutAction} className="mt-2 border-t border-[var(--border)] pt-2">
                <button className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]" type="submit">
                  <LogOut aria-hidden="true" size={18} />
                  Sign out
                </button>
              </form>
            </div>
          ) : null}
        </header>
        <div className="w-full min-w-0 max-w-full">{children}</div>
      </div>
    </div>
  );
}
