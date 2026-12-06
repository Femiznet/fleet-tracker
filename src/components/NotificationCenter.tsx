'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, X } from 'lucide-react';
import {
  dismissAllArrivalNotificationsAction,
  dismissAllDispatchCreatedNotificationsAction,
  dismissArrivalNotificationAction,
  dismissDispatchCreatedNotificationAction,
  listArrivalNotificationsAction,
  listDispatchCreatedNotificationsAction,
  type ArrivalNotificationItem,
  type DispatchCreatedNotificationItem,
} from '@/actions/notifications';
import { subscribeToFleetDataChanges } from '@/lib/fleet-data-events';
import { useToastStore } from '@/stores/toasts';

type OperationsNotification = {
  id: string;
  key: string;
  movementId: string;
  title: string;
  message: string;
  detail: string;
  createdAt: string;
  kind: 'arrival' | 'dispatch';
};

function mapArrivalNotification(
  notification: ArrivalNotificationItem,
): OperationsNotification {
  const outbound = notification.direction === 'outbound';

  return {
    id: notification.id,
    key: `arrival:${notification.id}`,
    movementId: notification.movementId,
    title: outbound ? 'Arrived at customer' : 'Returned to plant',
    message: outbound
      ? `${notification.truckNum} arrived at ${notification.destination}.`
      : `${notification.truckNum} returned to GASTECH PLANT.`,
    detail: `${notification.trackingMode === 'live' ? 'Live tracking' : 'Manual tracking'} · ${new Date(notification.arrivedAt).toLocaleString()}`,
    createdAt: notification.arrivedAt,
    kind: 'arrival',
  };
}

function mapDispatchNotification(
  notification: DispatchCreatedNotificationItem,
): OperationsNotification {
  return {
    id: notification.id,
    key: `dispatch:${notification.id}`,
    movementId: notification.movementId,
    title: 'Skid dispatched',
    message: notification.skidNum
      ? `Skid ${notification.skidNum} dispatched to ${notification.customerName} by truck ${notification.truckNum}.`
      : `Truck ${notification.truckNum} dispatched to ${notification.customerName}.`,
    detail: new Date(notification.createdAt).toLocaleString(),
    createdAt: notification.createdAt,
    kind: 'dispatch',
  };
}

export function NotificationCenter() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<OperationsNotification[]>(
    [],
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [clearingKey, setClearingKey] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const knownIdsRef = useRef(new Set<string>());
  const notify = useToastStore((state) => state.showToast);

  const refresh = useCallback(
    async (announceNew = false) => {
      try {
        const [arrivalsResult, dispatchesResult] = await Promise.all([
          listArrivalNotificationsAction(),
          listDispatchCreatedNotificationsAction(),
        ]);
        if (!mountedRef.current) return;
        if (!arrivalsResult.success || !dispatchesResult.success) {
          setLoadError(
            !arrivalsResult.success
              ? arrivalsResult.error.error
              : !dispatchesResult.success
                ? dispatchesResult.error.error
                : 'Could not load operations alerts.',
          );
          setIsLoading(false);
          return;
        }

        const allNotifications = [
          ...arrivalsResult.data.notifications.map(mapArrivalNotification),
          ...dispatchesResult.data.notifications.map(mapDispatchNotification),
        ].sort(
          (left, right) =>
            new Date(right.createdAt).getTime() -
            new Date(left.createdAt).getTime(),
        );

        if (announceNew && hasLoadedRef.current) {
          for (const notification of allNotifications) {
            if (!knownIdsRef.current.has(notification.key)) {
              notify(
                'success',
                `${notification.title} — ${notification.message}`,
              );
            }
          }
        }

        knownIdsRef.current = new Set(
          allNotifications.map((notification) => notification.key),
        );
        hasLoadedRef.current = true;
        setNotifications(allNotifications.slice(0, 30));
        setUnreadCount(
          arrivalsResult.data.unreadCount + dispatchesResult.data.unreadCount,
        );
        setLoadError(null);
        setIsLoading(false);
      } catch (caught) {
        if (!mountedRef.current) return;
        setLoadError(
          caught instanceof Error
            ? caught.message
            : 'Could not load operations alerts.',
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

    let hasPendingRefresh = false;
    const refreshAfterFleetDataChange = () => {
      if (document.visibilityState === 'visible') {
        void refresh(true);
      } else {
        hasPendingRefresh = true;
      }
    };
    const handleVisibilityChange = () => {
      if (!hasPendingRefresh || document.visibilityState !== 'visible') return;
      hasPendingRefresh = false;
      void refresh(true);
    };
    const unsubscribe = subscribeToFleetDataChanges(refreshAfterFleetDataChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(initialRefreshId);
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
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

  async function clearOne(notification: OperationsNotification) {
    setClearingKey(notification.key);
    try {
      const result =
        notification.kind === 'arrival'
          ? await dismissArrivalNotificationAction(notification.id)
          : await dismissDispatchCreatedNotificationAction(notification.id);
      if (!result.success) {
        notify('error', result.error.error);
        return;
      }

      setNotifications((current) =>
        current.filter((item) => item.key !== notification.key),
      );
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (caught) {
      notify(
        'error',
        caught instanceof Error
          ? caught.message
          : 'Could not clear this alert.',
      );
    } finally {
      setClearingKey(null);
    }
  }

  async function clearAll() {
    setIsClearingAll(true);
    try {
      const [arrivalsResult, dispatchesResult] = await Promise.all([
        dismissAllArrivalNotificationsAction(),
        dismissAllDispatchCreatedNotificationsAction(),
      ]);
      if (!arrivalsResult.success || !dispatchesResult.success) {
        notify(
          'error',
          !arrivalsResult.success
            ? arrivalsResult.error.error
            : !dispatchesResult.success
              ? dispatchesResult.error.error
              : 'Could not clear alerts.',
        );
        return;
      }

      setNotifications([]);
      setUnreadCount(0);
    } catch (caught) {
      notify(
        'error',
        caught instanceof Error ? caught.message : 'Could not clear alerts.',
      );
    } finally {
      setIsClearingAll(false);
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        aria-label={`Operations alerts${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={isOpen}
        aria-controls="operations-alerts-panel"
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
          id="operations-alerts-panel"
          aria-label="Operations alerts"
          className="fixed inset-x-3 top-16 z-[70] mx-auto max-h-[calc(100dvh-5rem)] w-auto max-w-[26rem] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-2xl lg:absolute lg:inset-x-auto lg:right-0 lg:top-full lg:mt-2 lg:mx-0 lg:max-h-none lg:w-96"
        >
          <header className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold">Operations alerts</h2>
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
              <p className="break-words [overflow-wrap:anywhere]">
                {loadError}
              </p>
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
              New automatic dispatches and arrivals will appear here.
            </p>
          ) : (
            <ul className="max-h-[min(65dvh,28rem)] divide-y divide-[var(--border)] overflow-y-auto">
              {notifications.map((notification) => (
                <li
                  key={notification.key}
                  className="flex items-start gap-2 px-3 py-3"
                >
                  <Link
                    href={`/movements?movementId=${encodeURIComponent(notification.movementId)}`}
                    prefetch={false}
                    onClick={() => setIsOpen(false)}
                    className="min-w-0 flex-1 rounded-lg p-2 text-left hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <span
                      className={`block break-words text-sm font-bold leading-snug [overflow-wrap:anywhere] ${
                        notification.kind === 'dispatch'
                          ? 'text-[var(--success)]'
                          : 'text-[var(--fg)]'
                      }`}
                    >
                      {notification.title}
                    </span>
                    <span className="mt-1 block whitespace-normal break-words text-sm leading-5 [overflow-wrap:anywhere]">
                      {notification.message}
                    </span>
                    <span className="mt-1 block break-words text-xs leading-5 text-[var(--muted)] [overflow-wrap:anywhere]">
                      {notification.detail}
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Clear alert: ${notification.title} — ${notification.message}`}
                    onClick={() => void clearOne(notification)}
                    disabled={clearingKey === notification.key || isClearingAll}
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
