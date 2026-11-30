'use client';

import { useState, type FocusEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Factory,
  Home as HomeIcon,
  LogOut,
  MapPinned,
  Menu,
  PackagePlus,
  Settings2,
} from 'lucide-react';
import { FleetBrand } from './FleetBrand';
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
    id: 'plant-status',
    label: 'Plant status',
    href: '/plant-status',
    icon: Factory,
  },
  {
    id: 'cron-settings',
    label: 'Cron controls',
    href: '/admin/cron',
    icon: Settings2,
  },
] as const;

type ActiveSection = (typeof navigationItems)[number]['id'];

function PrimaryNavigation({
  activeSection,
  compact,
}: {
  activeSection: ActiveSection | undefined;
  compact: boolean;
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
            title={compact ? item.label : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-xl py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] ${
              compact ? 'justify-center px-2' : 'px-3'
            } ${
              isActive
                ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]'
            }`}
          >
            <Icon aria-hidden="true" size={18} />
            <span className={compact ? 'sr-only' : undefined}>
              {item.label}
            </span>
          </Link>
        );
      })}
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
  const [mobileMenuOpenAt, setMobileMenuOpenAt] = useState<string | null>(null);
  const isMobileMenuOpen = mobileMenuOpenAt === pathname;
  const [isPinnedOpen, setIsPinnedOpen] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const isExpanded = isPinnedOpen || isHovered || isFocused;

  function handleSidebarBlur(event: FocusEvent<HTMLElement>) {
    const nextTarget = event.relatedTarget;
    if (
      !(nextTarget instanceof Node) ||
      !event.currentTarget.contains(nextTarget)
    ) {
      setIsFocused(false);
    }
  }

  function togglePinnedOpen() {
    const nextPinnedOpen = !isPinnedOpen;
    setIsPinnedOpen(nextPinnedOpen);
    if (!nextPinnedOpen) {
      setIsHovered(false);
      setIsFocused(false);
    }
  }

  if (isAuthPage) return <>{children}</>;

  return (
    <div className="min-h-screen md:flex">
      <div
        aria-hidden="true"
        className={`hidden shrink-0 md:block ${
          isPinnedOpen ? 'md:w-64' : 'md:w-20'
        }`}
      />
      <aside
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocus={() => setIsFocused(true)}
        onBlur={handleSidebarBlur}
        className={`fixed inset-y-0 left-0 z-50 hidden overflow-x-hidden border-r border-[var(--border)] bg-[var(--card)] p-3 transition-[width] duration-200 ease-in-out md:flex md:flex-col ${
          isExpanded ? `w-64 ${isPinnedOpen ? '' : 'shadow-xl'}` : 'w-20'
        }`}
      >
        <div
          className={`flex gap-2 ${
            isExpanded
              ? 'items-center justify-between'
              : 'flex-col items-center'
          }`}
        >
          <FleetBrand compact={!isExpanded} />
          <button
            type="button"
            onClick={togglePinnedOpen}
            aria-label={isPinnedOpen ? 'Collapse sidebar' : 'Keep sidebar open'}
            aria-pressed={isPinnedOpen}
            title={isPinnedOpen ? 'Collapse sidebar' : 'Keep sidebar open'}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--bg)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            {isPinnedOpen ? (
              <ChevronLeft aria-hidden="true" size={19} />
            ) : (
              <ChevronRight aria-hidden="true" size={19} />
            )}
          </button>
        </div>
        <div className="mt-8">
          <p
            className={`mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)] ${
              isExpanded ? '' : 'sr-only'
            }`}
          >
            Workspace
          </p>
          <PrimaryNavigation
            activeSection={activeSection}
            compact={!isExpanded}
          />
        </div>
        {isExpanded ? (
          <p className="mt-auto border-t border-[var(--border)] px-3 pt-4 text-xs font-medium text-[var(--muted)]">
            Fleet operations
          </p>
        ) : null}
        <form action={signOutAction} className="mt-3">
          <button
            aria-label="Sign out"
            className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--bg)] hover:text-[var(--fg)] ${
              isExpanded ? '' : 'justify-center'
            }`}
            type="submit"
          >
            <LogOut aria-hidden="true" size={18} />
            <span className={isExpanded ? undefined : 'sr-only'}>Sign out</span>
          </button>
        </form>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 flex min-h-16 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 sm:px-6 md:hidden">
          <FleetBrand />
          <details
            open={isMobileMenuOpen}
            onToggle={(event) =>
              setMobileMenuOpenAt(event.currentTarget.open ? pathname : null)
            }
            className="relative"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-semibold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]">
              <Menu aria-hidden="true" size={18} />
              Menu
            </summary>
            <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xl">
              <PrimaryNavigation
                activeSection={activeSection}
                compact={false}
              />
            </div>
          </details>
          <form action={signOutAction}>
            <button
              className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-semibold"
              type="submit"
            >
              Sign out
            </button>
          </form>
        </header>
        {children}
      </div>
    </div>
  );
}
