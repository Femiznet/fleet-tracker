'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, X } from 'lucide-react';
import {
  dismissAllArrivalNotificationsAction,
  dismissArrivalNotificationAction,
  listArrivalNotificationsAction,
  type ArrivalNotificationItem,
} from '@/actions/notifications';
import { useToastStore } from '@/stores/toasts';

function arrivalMessage(notification: ArrivalNotificationItem) {
  return notification.direction === 'outbound'
    ? `${notification.truckNum} arrived at ${notification.destination}.`
    : `${notification.truckNum} returned to GASTECH PLANT.`;
}

function arrivalTitle(notification: ArrivalNotificationItem) {
  return notification.direction === 'outbound'
    ? 'Arrived at customer'
    : 'Returned to plant';
}

export function NotificationCenter() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<ArrivalNotificationItem[]>(
    [],
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [clearingId, setClearingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const knownIdsRef = useRef(new Set<string>());
  const notify = useToastStore((state) => state.showToast);

  const refresh = useCallback(
    async (announceNew = false) => {
      try {
        const result = await listArrivalNotificationsAction();
        if (!mountedRef.current) return;
        if (!result.success) {
          setLoadError(result.error.error);
          setIsLoading(false);
          return;
        }

        if (announceNew && hasLoadedRef.current) {
          for (const notification of result.data.notifications) {
            if (!knownIdsRef.current.has(notification.id)) {
              notify('success', arrivalMessage(notification));
            }
          }
        }

        knownIdsRef.current = new Set(
          result.data.notifications.map((notification) => notification.id),
        );
        hasLoadedRef.current = true;
        setNotifications(result.data.notifications);
        setUnreadCount(result.data.unreadCount);
        setLoadError(null);
        setIsLoading(false);
      } catch (caught) {
        if (!mountedRef.current) return;
        setLoadError(
          caught instanceof Error
            ? caught.message
            : 'Could not load arrival notifications.',
        );
        setIsLoading(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    mountedRef.current = true;
    const initialRefreshId = window.setTimeout(() => {
      void refresh();
    }, 0);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(true);
    }, 20_000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh(true);
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(initialRefreshId);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }

    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  async function clearOne(notificationId: string) {
    setClearingId(notificationId);
    try {
      const result = await dismissArrivalNotificationAction(notificationId);
      if (!result.success) {
        notify('error', result.error.error);
        return;
      }

      setNotifications((current) =>
        current.filter((notification) => notification.id !== notificationId),
      );
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (caught) {
      notify(
        'error',
        caught instanceof Error
          ? caught.message
          : 'Could not clear arrival notification.',
      );
    } finally {
      setClearingId(null);
    }
  }

  async function clearAll() {
    setIsClearingAll(true);
    try {
      const result = await dismissAllArrivalNotificationsAction();
      if (!result.success) {
        notify('error', result.error.error);
        return;
      }

      setNotifications([]);
      setUnreadCount(0);
    } catch (caught) {
      notify(
        'error',
        caught instanceof Error
          ? caught.message
          : 'Could not clear arrival notifications.',
      );
    } finally {
      setIsClearingAll(false);
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        aria-label={`Arrival notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={isOpen}
        aria-controls="arrival-notifications-panel"
        onClick={() => {
          const nextOpen = !isOpen;
          setIsOpen(nextOpen);
          if (nextOpen) void refresh();
        }}
        className="relative grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-sm transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <Bell aria-hidden="true" size={19} />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-[var(--critical)] px-1 text-[10px] font-bold leading-none text-white"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <section
          id="arrival-notifications-panel"
          aria-label="Arrival notifications"
          className="absolute right-0 top-full z-[70] mt-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-2xl"
        >
          <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold">Arrival notifications</h2>
              <p className="text-xs text-[var(--muted)]" aria-live="polite">
                {unreadCount === 0
                  ? 'You’re all caught up.'
                  : `${unreadCount} uncleared ${unreadCount === 1 ? 'alert' : 'alerts'}`}
              </p>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void clearAll()}
                disabled={isClearingAll}
                className="min-h-10 shrink-0 rounded-lg px-2 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--brand-soft)] disabled:opacity-50"
              >
                {isClearingAll ? 'Clearing…' : 'Clear all'}
              </button>
            ) : null}
          </header>

          {loadError ? (
            <div role="alert" className="p-4 text-sm text-[var(--critical)]">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={() => void refresh()}
                className="mt-2 min-h-10 rounded-lg px-2 font-semibold hover:bg-[var(--surface)]"
              >
                Try again
              </button>
            </div>
          ) : isLoading ? (
            <p role="status" className="p-4 text-sm text-[var(--muted)]">
              Loading alerts…
            </p>
          ) : notifications.length === 0 ? (
            <p className="p-4 text-sm text-[var(--muted)]">
              New customer and plant arrivals will appear here.
            </p>
          ) : (
            <ul className="max-h-[min(65dvh,28rem)] divide-y divide-[var(--border)] overflow-y-auto">
              {notifications.map((notification) => (
                <li
                  key={notification.id}
                  className="flex items-start gap-2 px-3 py-3"
                >
                  <Link
                    href={`/movements?movementId=${encodeURIComponent(notification.movementId)}`}
                    onClick={() => setIsOpen(false)}
                    className="min-w-0 flex-1 rounded-lg p-1 text-left hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <span className="block text-sm font-bold">
                      {arrivalTitle(notification)}
                    </span>
                    <span className="mt-0.5 block text-sm">
                      {arrivalMessage(notification)}
                    </span>
                    <span className="mt-1 block text-xs text-[var(--muted)]">
                      {notification.trackingMode === 'live'
                        ? 'Live tracking'
                        : 'Manual tracking'}{' '}
                      · {new Date(notification.arrivedAt).toLocaleString()}
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Clear alert for truck ${notification.truckNum}`}
                    onClick={() => void clearOne(notification.id)}
                    disabled={clearingId === notification.id || isClearingAll}
                    className="grid size-10 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)] disabled:opacity-50"
                  >
                    <X aria-hidden="true" size={17} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
