'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, X } from 'lucide-react';
import {
  dismissAllArrivalNotificationsAction,
  dismissAllDispatchCreatedNotificationsAction,
  dismissArrivalNotificationAction,
  dismissDispatchCreatedNotificationAction,
  type ArrivalNotificationItem,
  type DispatchCreatedNotificationItem,
} from '@/actions/notifications';
import type { ActionResult } from '@/actions/action-result';
import { subscribeToFleetDataChanges } from '@/lib/events/fleet-data-events';
import { useToastStore } from '@/stores/toasts';
import { PendingButton } from '@/components/ui/pending-button';
import { Spinner } from '@/components/ui/spinner';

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

type NotificationLists = {
  arrivals: {
    notifications: ArrivalNotificationItem[];
    unreadCount: number;
  };
  dispatches: {
    notifications: DispatchCreatedNotificationItem[];
    unreadCount: number;
  };
};

type NotificationFilter = 'all' | 'arrival' | 'dispatch';

function formatRelativeTime(timestamp: string): string {
  const date = new Date(timestamp);
  const elapsedSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const absoluteSeconds = Math.abs(elapsedSeconds);

  if (absoluteSeconds < 60) return 'Just now';

  const formatter = new Intl.RelativeTimeFormat(undefined, {
    numeric: 'auto',
  });
  if (absoluteSeconds < 60 * 60) {
    return formatter.format(Math.round(elapsedSeconds / 60), 'minute');
  }
  if (absoluteSeconds < 24 * 60 * 60) {
    return formatter.format(Math.round(elapsedSeconds / (60 * 60)), 'hour');
  }
  if (absoluteSeconds < 7 * 24 * 60 * 60) {
    return formatter.format(Math.round(elapsedSeconds / (24 * 60 * 60)), 'day');
  }
  return date.toLocaleDateString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isArrivalNotification(
  value: unknown,
): value is ArrivalNotificationItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.movementId === 'string' &&
    (value.direction === 'inbound' || value.direction === 'outbound') &&
    typeof value.truckNum === 'string' &&
    typeof value.destination === 'string' &&
    (value.trackingMode === 'live' || value.trackingMode === 'manual') &&
    typeof value.arrivedAt === 'string' &&
    (typeof value.readAt === 'string' || value.readAt === null)
  );
}

function isDispatchNotification(
  value: unknown,
): value is DispatchCreatedNotificationItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.movementId === 'string' &&
    typeof value.customerName === 'string' &&
    typeof value.truckNum === 'string' &&
    (typeof value.skidNum === 'string' || value.skidNum === null) &&
    typeof value.createdAt === 'string' &&
    (typeof value.readAt === 'string' || value.readAt === null)
  );
}

function isNotificationLists(value: unknown): value is NotificationLists {
  return (
    isRecord(value) &&
    isRecord(value.arrivals) &&
    Array.isArray(value.arrivals.notifications) &&
    value.arrivals.notifications.every(isArrivalNotification) &&
    typeof value.arrivals.unreadCount === 'number' &&
    Number.isFinite(value.arrivals.unreadCount) &&
    isRecord(value.dispatches) &&
    Array.isArray(value.dispatches.notifications) &&
    value.dispatches.notifications.every(isDispatchNotification) &&
    typeof value.dispatches.unreadCount === 'number' &&
    Number.isFinite(value.dispatches.unreadCount)
  );
}

function isNotificationResult(
  value: unknown,
): value is ActionResult<NotificationLists> {
  if (!isRecord(value)) return false;
  if (value.success === true) return isNotificationLists(value.data);
  if (value.success !== false || !isRecord(value.error)) return false;

  return (
    typeof value.error.error === 'string' &&
    typeof value.error.status === 'number'
  );
}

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
    detail:
      notification.trackingMode === 'live'
        ? 'Live tracking'
        : 'Manual tracking',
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
    detail: 'Dispatch created',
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
  const [notificationFilter, setNotificationFilter] =
    useState<NotificationFilter>('all');
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const knownIdsRef = useRef(new Set<string>());
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const refreshRequestedRef = useRef(false);
  const notify = useToastStore((state) => state.showToast);
  const filteredNotifications =
    notificationFilter === 'all'
      ? notifications
      : notifications.filter(
          (notification) => notification.kind === notificationFilter,
        );

  const refresh = useCallback(
    (announceNew = false) => {
      if (refreshInFlightRef.current) {
        refreshRequestedRef.current = true;
        return refreshInFlightRef.current;
      }

      const refreshPromise = (async () => {
        try {
          const response = await fetch('/api/notifications', {
            cache: 'no-store',
          });
          const payload: unknown = await response.json();
          if (!mountedRef.current) return;
          if (!response.ok) {
            setLoadError(
              isNotificationResult(payload) && !payload.success
                ? payload.error.error
                : isRecord(payload) && typeof payload.error === 'string'
                  ? payload.error
                  : 'Could not load operations alerts.',
            );
            setIsLoading(false);
            return;
          }

          if (!isNotificationResult(payload)) {
            throw new Error('Received an invalid operations alerts response.');
          }
          if (!payload.success) {
            setLoadError(payload.error.error);
            setIsLoading(false);
            return;
          }

          const { arrivals, dispatches } = payload.data;
          const allNotifications = [
            ...arrivals.notifications.map(mapArrivalNotification),
            ...dispatches.notifications.map(mapDispatchNotification),
          ].sort(
            (left, right) =>
              new Date(right.createdAt).getTime() -
              new Date(left.createdAt).getTime(),
          );

          if (announceNew && hasLoadedRef.current && !isOpen) {
            for (const notification of allNotifications) {
              if (!knownIdsRef.current.has(notification.key)) {
                notify(
                  'success',
                  `${notification.title} — ${notification.message}`,
                  notification.key,
                );
              }
            }
          }

          knownIdsRef.current = new Set(
            allNotifications.map((notification) => notification.key),
          );
          hasLoadedRef.current = true;
          setNotifications(allNotifications.slice(0, 30));
          setUnreadCount(arrivals.unreadCount + dispatches.unreadCount);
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
      })();

      refreshInFlightRef.current = refreshPromise;
      void refreshPromise.finally(() => {
        if (refreshInFlightRef.current !== refreshPromise) return;
        refreshInFlightRef.current = null;
        if (refreshRequestedRef.current) {
          refreshRequestedRef.current = false;
          void refresh(announceNew);
        }
      });

      return refreshPromise;
    },
    [isOpen, notify],
  );

  useEffect(() => {
    mountedRef.current = true;
    const initialRefreshId = window.setTimeout(() => {
      void refresh();
    }, 0);

    let hasPendingRefresh = false;
    let eventDebounceId: number | null = null;
    const refreshAfterFleetDataChange = () => {
      if (document.visibilityState !== 'visible') {
        hasPendingRefresh = true;
        return;
      }
      if (eventDebounceId !== null) window.clearTimeout(eventDebounceId);
      eventDebounceId = window.setTimeout(() => {
        eventDebounceId = null;
        void refresh(true);
      }, 250);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (!hasPendingRefresh) {
        void refresh(false);
        return;
      }
      hasPendingRefresh = false;
      void refresh(true);
    };
    const fallbackPollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh(false);
      }
    }, 30000);
    const unsubscribe = subscribeToFleetDataChanges(
      refreshAfterFleetDataChange,
    );
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(initialRefreshId);
      if (eventDebounceId !== null) window.clearTimeout(eventDebounceId);
      window.clearInterval(fallbackPollId);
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

  async function markAllRead() {
    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error('Could not mark alerts as read.');
      }

      setUnreadCount(0);
      await refresh();
    } catch (caught) {
      notify(
        'error',
        caught instanceof Error
          ? caught.message
          : 'Could not mark alerts as read.',
      );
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
          if (nextOpen) {
            void markAllRead();
          }
        }}
        className="relative grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-sm transition-colors hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <Bell aria-hidden="true" size={19} />
        {unreadCount > 0 ? (
          unreadCount === 1 ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-[var(--bg)] bg-[var(--critical)]"
            />
          ) : (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-[var(--bg)] bg-[var(--critical)] px-1 text-[10px] font-bold leading-none text-white"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )
        ) : null}
      </button>

      {isOpen ? (
        <section
          id="operations-alerts-panel"
          aria-label="Operations alerts"
          className="motion-safe:animate-[notification-enter_180ms_ease-out] fixed inset-x-3 top-16 z-[70] mx-auto max-h-[calc(100dvh-5rem)] w-auto max-w-[26rem] origin-top-right overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-2xl lg:absolute lg:inset-x-auto lg:right-0 lg:top-full lg:mt-2 lg:mx-0 lg:max-h-none lg:w-96"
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
              <PendingButton
                pending={isClearingAll}
                pendingLabel="Clearing..."
                idleLabel="Clear all"
                type="button"
                onClick={() => void clearAll()}
                className="min-h-10 shrink-0 rounded-lg px-2 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--brand-soft)] disabled:opacity-50"
              />
            ) : null}
          </header>

          <div
            role="tablist"
            aria-label="Notification filters"
            className="grid grid-cols-3 gap-1 border-b border-[var(--border)] px-3 py-2"
          >
            {(
              [
                ['all', 'All'],
                ['arrival', 'Arrivals'],
                ['dispatch', 'Dispatches'],
              ] as const
            ).map(([filter, label]) => {
              const count =
                filter === 'all'
                  ? notifications.length
                  : notifications.filter(
                      (notification) => notification.kind === filter,
                    ).length;

              return (
                <button
                  key={filter}
                  type="button"
                  role="tab"
                  aria-selected={notificationFilter === filter}
                  onClick={() => setNotificationFilter(filter)}
                  className={`min-h-9 rounded-lg px-2 text-xs font-semibold transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                    notificationFilter === filter
                      ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
                      : 'text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]'
                  }`}
                >
                  {label}
                  <span className="ml-1 tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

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
          ) : filteredNotifications.length === 0 ? (
            <p className="p-4 text-sm text-[var(--muted)]">
              {notifications.length === 0
                ? 'New automatic dispatches and arrivals will appear here.'
                : `No ${notificationFilter === 'arrival' ? 'arrival' : notificationFilter === 'dispatch' ? 'dispatch' : ''} alerts in this view.`}
            </p>
          ) : (
            <ul className="max-h-[min(65dvh,28rem)] divide-y divide-[var(--border)] overflow-y-auto">
              {filteredNotifications.map((notification) => (
                <li
                  key={notification.key}
                  className="motion-safe:animate-[item-enter_160ms_ease-out] flex items-start gap-2 px-3 py-3 transition-colors duration-200"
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
                    <time
                      dateTime={notification.createdAt}
                      title={new Date(notification.createdAt).toLocaleString()}
                      className="mt-0.5 block text-xs leading-5 text-[var(--muted)]"
                    >
                      {formatRelativeTime(notification.createdAt)}
                    </time>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Clear alert: ${notification.title} — ${notification.message}`}
                    onClick={() => void clearOne(notification)}
                    disabled={clearingKey === notification.key || isClearingAll}
                    className="grid size-10 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)] disabled:opacity-50"
                  >
                    {clearingKey === notification.key ? (
                      <Spinner label="Clearing alert" className="size-4" />
                    ) : (
                      <X aria-hidden="true" size={17} />
                    )}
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
