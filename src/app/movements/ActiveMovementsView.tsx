'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Activity, SlidersHorizontal } from 'lucide-react';
import {
  cancelMovementAction,
  cancelTripAction,
  completeMovementAction,
  performManualDispatchAction,
  restartTripAction,
  switchDispatchTrackingModeAction,
} from '@/actions/movements';
import type { ActionResult } from '@/actions/action-result';
import { ClearFieldButton } from '@/components/ClearFieldButton';
import { LocationFreshness } from '@/components/LocationFreshness';
import { Skeleton } from '@/components/ui/skeleton';
import { SafePackage } from '@/components/ui/safe-package';
import { listReturnableSkidsAction } from '@/actions/skids';
import { listDispatchTrucksAction } from '@/actions/trucks';
import type {
  MovementListItem,
  MovementListPage,
} from '@/generated/movements-feature';
import { movementListActionResponseSchema } from '@/lib/movements/movement-response-schemas';
import {
  announceFleetDataChanged,
  subscribeToFleetDataChanges,
} from '@/lib/events/fleet-data-events';
import {
  useMovementFormDraftHydration,
  useMovementFormDraftStore,
  type ActiveMovementFilters,
} from '@/stores/movement-form-drafts';
import { useToastStore } from '@/stores/toasts';
import {
  formatMovementTimestamp,
  getMovementStatusLabel,
  getMovementTypeLabel,
  getStatusBadgeClasses,
  getTripRouteLabel,
} from './movement-ui';
import { ChangeDispatchDestination } from './ChangeDispatchDestination';
import { CloseAllMovementsControl } from './CloseAllMovementsControl';

const PAGE_SIZE = 25;
const FLEET_DATA_REFRESH_INTERVAL_MS = 30_000;

type ReturnableSkid = {
  id: string;
  skidNum: string;
  locationGroup: 'customer' | 'plant' | 'pending';
};

type MovementTypeFilter = ActiveMovementFilters['type'];
type TrackingModeFilter = ActiveMovementFilters['trackingMode'];
type ProgressStatusFilter = ActiveMovementFilters['progressStatus'];
type ActiveMovementPage = MovementListPage;
type ReturnTripTruck = {
  id: string;
  truckNum: string;
  currentLoc: string;
  geofenceType: 'plant' | 'customer' | 'service' | 'other' | null;
};
type ReturnTripTruckSource = ReturnTripTruck & { isAtPlant: boolean };
type ActiveMovementsQuery = {
  limit: number;
  offset: number;
  movementId?: string;
  search?: string;
  type?: Exclude<MovementTypeFilter, 'all'>;
  trackingMode?: Exclude<TrackingModeFilter, 'all'>;
  progressStatus?: Exclude<ProgressStatusFilter, 'all'>;
};

async function fetchActiveMovements(
  query: ActiveMovementsQuery,
): Promise<ActionResult<ActiveMovementPage>> {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) searchParams.set(key, String(value));
  }

  const response = await fetch(
    `/api/movements/active?${searchParams.toString()}`,
    { cache: 'no-store' },
  );
  const payload: unknown = await response.json();
  const result = movementListActionResponseSchema.safeParse(payload);

  if (!result.success || (!response.ok && result.data.success)) {
    throw new Error('Received an invalid active movements response.');
  }

  return result.data;
}

function getReturnTripTrucks(trucks: ReturnTripTruckSource[]) {
  return trucks
    .filter((truck) => {
      const location = truck.currentLoc.trim();
      return (
        !truck.isAtPlant &&
        location.length > 0 &&
        location.toUpperCase() !== 'PENDING'
      );
    })
    .map(({ id, truckNum, currentLoc, geofenceType }) => ({
      id,
      truckNum,
      currentLoc,
      geofenceType,
    }));
}

const movementTypeOptions: {
  value: MovementTypeFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All types' },
  { value: 'dispatch', label: 'Dispatch' },
  { value: 'service', label: 'Service' },
  { value: 'others', label: 'Other' },
  { value: 'pickup', label: 'Return to plant' },
];

const progressStatusOptions: {
  value: ProgressStatusFilter;
  label: string;
}[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'in_transit', label: 'On the way' },
  { value: 'at_destination', label: 'At customer' },
  { value: 'at_plant', label: 'At plant' },
  { value: 'other', label: 'Other / location unknown' },
];

function getProgressTrip(movement: MovementListItem) {
  return (
    movement.trips.find((item) => item.status === 'in_transit') ??
    [...movement.trips].reverse().find((item) => item.status === 'arrived')
  );
}

function getProgress(movement: MovementListItem) {
  const trip = getProgressTrip(movement);
  const currentLocation = movement.truck.currentLoc.trim();
  const locationLabel =
    currentLocation && currentLocation.toLowerCase() !== 'pending'
      ? `At ${currentLocation}`
      : 'Location not available';

  if (isAtPlant(currentLocation)) {
    return {
      status: 'at_plant' as const,
      label: 'At plant',
      route: trip ? getTripRouteLabel(trip) : null,
    };
  }

  if (!trip) {
    return { status: 'other' as const, label: locationLabel, route: null };
  }

  const atDestination =
    currentLocation.toUpperCase() === trip.destination.trim().toUpperCase();

  return {
    status: atDestination
      ? ('at_destination' as const)
      : trip.status === 'in_transit'
        ? ('in_transit' as const)
        : ('other' as const),
    label: atDestination
      ? 'At customer'
      : trip.status === 'in_transit'
        ? 'On the way'
        : locationLabel,
    route: getTripRouteLabel(trip),
  };
}

function isAtPlant(currentLocation: string) {
  return currentLocation.trim().toUpperCase() === 'GASTECH PLANT';
}

function ActiveMovementListSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading active movements"
      className="grid gap-2"
    >
      {[0, 1, 2].map((item) => (
        <article
          key={item}
          className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:p-4"
        >
          <div className="flex min-h-14 items-start justify-between gap-3 px-1.5 py-1">
            <div className="min-w-0 flex-1">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="mt-1 h-3 w-20" />
            </div>
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <Skeleton className="mx-1.5 mt-3 h-4 w-3/4" />
        </article>
      ))}
    </div>
  );
}

function getActiveTrip(
  movement: MovementListItem,
  direction: MovementListItem['trips'][number]['direction'],
) {
  return movement.trips.find(
    (trip) => trip.direction === direction && trip.status !== 'cancelled',
  );
}

function getErrorMessage(
  error: unknown,
  fallback = 'Could not load active movements.',
) {
  return error instanceof Error ? error.message : fallback;
}

export function ActiveMovementsView({
  initialMovementId,
}: {
  initialMovementId?: string;
}) {
  const hasHydrated = useMovementFormDraftHydration();
  const activeFilters = useMovementFormDraftStore(
    (state) => state.activeFilters,
  );
  const updateActiveFilters = useMovementFormDraftStore(
    (state) => state.updateActiveFilters,
  );
  const hydrationError = useMovementFormDraftStore(
    (state) => state.hydrationError,
  );
  const { search, type, trackingMode, progressStatus } = activeFilters;
  const setSearch = (search: string) => updateActiveFilters({ search });
  const setType = (type: MovementTypeFilter) => updateActiveFilters({ type });
  const setTrackingMode = (trackingMode: TrackingModeFilter) =>
    updateActiveFilters({ trackingMode });
  const setProgressStatus = (progressStatus: ProgressStatusFilter) =>
    updateActiveFilters({ progressStatus });
  const [items, setItems] = useState<MovementListItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [expandedMovementId, setExpandedMovementId] = useState<string | null>(
    initialMovementId ?? null,
  );
  const completionForm = useMovementFormDraftStore(
    (state) => state.completionForm,
  );
  const updateCompletionForm = useMovementFormDraftStore(
    (state) => state.updateCompletionForm,
  );
  const resetCompletionForm = useMovementFormDraftStore(
    (state) => state.resetCompletionForm,
  );
  const completionMovementId = completionForm.movementId;
  const completionSkidId = completionForm.skidId;
  const completionSkidSearch = completionForm.skidSearch;
  const completionNote = completionForm.note;
  const completionSkidState = completionForm.skidState;
  const [returnableSkids, setReturnableSkids] = useState<ReturnableSkid[]>([]);
  const [returnableSkidsLoading, setReturnableSkidsLoading] = useState(false);
  const [returnableSkidsError, setReturnableSkidsError] = useState<
    string | null
  >(null);
  const setCompletionSkidId = (skidId: string) =>
    updateCompletionForm({ skidId });
  const setCompletionSkidSearch = (skidSearch: string) =>
    updateCompletionForm({ skidSearch });
  const setCompletionNote = (note: string) => updateCompletionForm({ note });
  const setCompletionSkidState = (skidState: 'empty' | 'loaded' | '') =>
    updateCompletionForm({ skidState });
  const [confirmCancelTripId, setConfirmCancelTripId] = useState<string | null>(
    null,
  );
  const [cancelMovementDraft, setCancelMovementDraft] = useState<{
    movementId: string;
    reason: string;
  } | null>(null);
  const confirmCancelMovementId = cancelMovementDraft?.movementId ?? null;
  const cancelMovementReason = cancelMovementDraft?.reason ?? '';
  const [pendingMovementIds, setPendingMovementIds] = useState<Set<string>>(
    () => new Set(),
  );
  const notify = useToastStore((state) => state.showToast);
  const [returnTripTrucks, setReturnTripTrucks] = useState<ReturnTripTruck[]>(
    [],
  );
  const [returnTripError, setReturnTripError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const isMountedRef = useRef(false);
  const movementListPageRef = useRef({ offset, pageNumber });
  const initialMovementIdRef = useRef(initialMovementId);
  const pendingMovementIdsRef = useRef(new Set<string>());
  const pendingRefreshRequestedRef = useRef(false);
  const optimisticMovementVersions = useRef(new Map<string, number>());
  const movementViewVersion = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchDispatchTrucks = useCallback(() => listDispatchTrucksAction(), []);

  const refreshReturnTripTrucks = useCallback(async () => {
    try {
      const result = await fetchDispatchTrucks();
      if (!result.success) throw new Error(result.error.error);

      setReturnTripTrucks(getReturnTripTrucks(result.data));
      setReturnTripError(null);
    } catch (caught) {
      setReturnTripError(
        getErrorMessage(
          caught,
          'Could not check for trucks outside the plant.',
        ),
      );
    }
  }, [fetchDispatchTrucks]);

  useEffect(() => {
    let active = true;
    void fetchDispatchTrucks()
      .then((result) => {
        if (!active) return;
        if (!result.success) {
          setReturnTripError(result.error.error);
          return;
        }
        setReturnTripTrucks(getReturnTripTrucks(result.data));
        setReturnTripError(null);
      })
      .catch((caught: unknown) => {
        if (active) {
          setReturnTripError(
            getErrorMessage(
              caught,
              'Could not check for trucks outside the plant.',
            ),
          );
        }
      });

    return () => {
      active = false;
    };
  }, [fetchDispatchTrucks]);

  function beginFilterChange() {
    requestVersion.current += 1;
    movementViewVersion.current += 1;
    movementListPageRef.current = { offset: 0, pageNumber: 1 };
    setLoading(true);
    setError(null);
    setItems([]);
    setOffset(0);
    setPageNumber(1);
    setNextOffset(null);
    setExpandedMovementId(null);
    resetCompletionForm();
    setConfirmCancelTripId(null);
    setCancelMovementDraft(null);
  }

  function matchesCurrentFilters(movement: MovementListItem) {
    const searchTerm = search.trim().toLowerCase();
    const matchesSearch =
      !searchTerm ||
      movement.truck.truckNum.toLowerCase().includes(searchTerm) ||
      Boolean(movement.customer?.name.toLowerCase().includes(searchTerm));

    return (
      matchesSearch &&
      (type === 'all' || movement.type === type) &&
      (trackingMode === 'all' || movement.trackingMode === trackingMode) &&
      (progressStatus === 'all' ||
        getProgress(movement).status === progressStatus)
    );
  }

  function applyOptimisticMovement(
    movement: MovementListItem,
    updatedMovement: MovementListItem | null,
  ) {
    requestVersion.current += 1;
    const viewVersionAtStart = movementViewVersion.current;
    const previousItems = items;
    const previousIndex = previousItems.findIndex(
      (item) => item.id === movement.id,
    );
    const previousMovement = previousItems[previousIndex];
    const version =
      (optimisticMovementVersions.current.get(movement.id) ?? 0) + 1;
    optimisticMovementVersions.current.set(movement.id, version);
    const updatedItems = previousItems.flatMap((item) => {
      if (item.id !== movement.id) return [item];
      return updatedMovement && matchesCurrentFilters(updatedMovement)
        ? [updatedMovement]
        : [];
    });
    const removedFromList = updatedItems.length < previousItems.length;
    setItems(updatedItems);

    return {
      rollback: () => {
        if (
          !isMountedRef.current ||
          movementViewVersion.current !== viewVersionAtStart ||
          optimisticMovementVersions.current.get(movement.id) !== version
        ) {
          return;
        }

        setItems((currentItems) => {
          const currentIndex = currentItems.findIndex(
            (item) => item.id === movement.id,
          );
          if (!previousMovement) {
            return currentItems.filter((item) => item.id !== movement.id);
          }
          if (currentIndex >= 0) {
            return currentItems.map((item) =>
              item.id === movement.id ? previousMovement : item,
            );
          }

          const restoredItems = [...currentItems];
          restoredItems.splice(
            Math.min(previousIndex, restoredItems.length),
            0,
            previousMovement,
          );
          return restoredItems;
        });
      },
      onSuccess: () => {
        if (
          !isMountedRef.current ||
          movementViewVersion.current !== viewVersionAtStart
        ) {
          return;
        }
        if (!removedFromList) return;
        if (updatedItems.length === 0 && offset > 0) {
          changePage(
            Math.max(0, offset - PAGE_SIZE),
            Math.max(1, pageNumber - 1),
          );
        } else if (nextOffset !== null) {
          setNextOffset(offset + updatedItems.length);
        }
      },
    };
  }

  function replaceOptimisticTripId(
    movementId: string,
    optimisticTripId: string,
    tripId: string,
  ) {
    setItems((currentItems) =>
      currentItems.map((item) =>
        item.id === movementId
          ? {
              ...item,
              trips: item.trips.map((trip) =>
                trip.id === optimisticTripId ? { ...trip, id: tripId } : trip,
              ),
            }
          : item,
      ),
    );
  }

  async function runMovementAction<T>(
    operation: () => Promise<ActionResult<T>>,
    successMessage: string,
    rollback: () => void,
    onSuccess: (data: T) => void | Promise<void>,
    movementId: string,
  ) {
    if (pendingMovementIdsRef.current.has(movementId)) return;
    const nextPendingIds = new Set(pendingMovementIdsRef.current);
    nextPendingIds.add(movementId);
    pendingMovementIdsRef.current = nextPendingIds;
    setPendingMovementIds(nextPendingIds);

    try {
      let result: ActionResult<T>;
      try {
        result = await operation();
      } catch (caught) {
        rollback();
        notify('error', getErrorMessage(caught, 'Could not update movement.'));
        pendingRefreshRequestedRef.current = false;
        try {
          await refreshVisibleMovements(true, true);
        } catch (refreshError) {
          setError(
            getErrorMessage(refreshError, 'Could not refresh movements.'),
          );
        }
        return;
      }

      if (!result.success) {
        rollback();
        notify('error', result.error.error);
        pendingRefreshRequestedRef.current = false;
        try {
          await refreshVisibleMovements(true, true);
        } catch (refreshError) {
          setError(
            getErrorMessage(refreshError, 'Could not refresh movements.'),
          );
        }
        return;
      }

      announceFleetDataChanged();
      notify('success', successMessage);
      try {
        await onSuccess(result.data);
      } catch (caught) {
        notify(
          'error',
          `Movement saved, but the view could not update: ${getErrorMessage(caught)}`,
        );
      }
      pendingRefreshRequestedRef.current = false;
      try {
        await refreshVisibleMovements(true, true);
      } catch (caught) {
        notify(
          'error',
          `Movement saved, but the view could not update: ${getErrorMessage(caught)}`,
        );
      }
    } finally {
      const nextPendingIds = new Set(pendingMovementIdsRef.current);
      nextPendingIds.delete(movementId);
      pendingMovementIdsRef.current = nextPendingIds;
      setPendingMovementIds(nextPendingIds);
      if (nextPendingIds.size === 0 && pendingRefreshRequestedRef.current) {
        pendingRefreshRequestedRef.current = false;
        void refreshVisibleMovements().catch((caught: unknown) => {
          if (isMountedRef.current) {
            setError(getErrorMessage(caught, 'Could not refresh movements.'));
          }
        });
      }
    }
  }

  const refreshVisibleMovements = useCallback(
    async (refreshReturnTrips = true, allowPendingMutation = false) => {
      if (pendingMovementIdsRef.current.size > 0 && !allowPendingMutation) {
        pendingRefreshRequestedRef.current = true;
        return;
      }

      const requestVersionAtStart = ++requestVersion.current;
      const movementId = initialMovementIdRef.current;
      const { offset: currentOffset } = movementListPageRef.current;
      const filters = useMovementFormDraftStore.getState().activeFilters;
      if (isMountedRef.current) {
        setError(null);
      }

      try {
        const result = await fetchActiveMovements(
          movementId
            ? { limit: PAGE_SIZE, offset: 0, movementId }
            : {
                limit: PAGE_SIZE,
                offset: currentOffset,
                ...(filters.search.trim()
                  ? { search: filters.search.trim() }
                  : {}),
                ...(filters.type !== 'all' ? { type: filters.type } : {}),
                ...(filters.trackingMode !== 'all'
                  ? { trackingMode: filters.trackingMode }
                  : {}),
                ...(filters.progressStatus !== 'all'
                  ? { progressStatus: filters.progressStatus }
                  : {}),
              },
        );

        if (!result.success) throw new Error(result.error.error);
        if (requestVersion.current !== requestVersionAtStart) return;

        setItems(result.data.items);
        setNextOffset(result.data.nextOffset);
        if (movementId) initialMovementIdRef.current = undefined;
        if (refreshReturnTrips) void refreshReturnTripTrucks();
      } finally {
        if (
          isMountedRef.current &&
          requestVersion.current === requestVersionAtStart
        ) {
          setLoading(false);
        }
      }
    },
    [refreshReturnTripTrucks],
  );

  useEffect(() => {
    if (!hasHydrated) return;

    function refreshWhenReady() {
      if (document.visibilityState !== 'visible') return;
      if (pendingMovementIdsRef.current.size > 0) {
        pendingRefreshRequestedRef.current = true;
        return;
      }
      void refreshVisibleMovements().catch((caught: unknown) => {
        if (isMountedRef.current) {
          setError(getErrorMessage(caught, 'Could not refresh movements.'));
        }
      });
    }

    const unsubscribe = subscribeToFleetDataChanges(refreshWhenReady);
    const refreshInterval = window.setInterval(
      refreshWhenReady,
      FLEET_DATA_REFRESH_INTERVAL_MS,
    );
    window.addEventListener('focus', refreshWhenReady);

    return () => {
      unsubscribe();
      window.clearInterval(refreshInterval);
      window.removeEventListener('focus', refreshWhenReady);
    };
  }, [hasHydrated, refreshVisibleMovements]);

  function runManualDispatch(
    movement: MovementListItem,
    action: 'arrived_customer' | 'returning',
  ) {
    if (pendingMovementIdsRef.current.has(movement.id)) return;
    const outboundTrip = getActiveTrip(movement, 'outbound');
    if (!outboundTrip) return;

    const optimisticInboundTripId = `optimistic-inbound-${movement.id}`;
    const updatedMovement: MovementListItem =
      action === 'arrived_customer'
        ? {
            ...movement,
            truck: {
              ...movement.truck,
              currentLoc: outboundTrip.destination,
            },
            trips: movement.trips.map((trip) =>
              trip.id === outboundTrip.id
                ? {
                    ...trip,
                    status: 'arrived',
                    arrived: true,
                    arrivedAt: new Date(),
                  }
                : trip,
            ),
          }
        : {
            ...movement,
            trips: [
              ...movement.trips,
              {
                id: optimisticInboundTripId,
                direction: 'inbound',
                status: 'in_transit',
                origin: movement.truck.currentLoc,
                destination: 'GASTECH PLANT',
                arrived: false,
                arrivedAt: null,
              },
            ],
          };
    const optimistic = applyOptimisticMovement(movement, updatedMovement);

    void runMovementAction(
      () => performManualDispatchAction(movement.id, { action }),
      action === 'arrived_customer'
        ? 'Marked as arrived at the customer.'
        : 'Trip back to the plant started.',
      optimistic.rollback,
      (result) => {
        if (action === 'returning') {
          if (!result.tripId) {
            throw new Error('The return trip ID was not returned.');
          }
          replaceOptimisticTripId(
            movement.id,
            optimisticInboundTripId,
            result.tripId,
          );
        }
        optimistic.onSuccess();
      },
      movement.id,
    );
  }

  function runCancelTrip(movement: MovementListItem, tripId: string) {
    if (pendingMovementIdsRef.current.has(movement.id)) return;
    const trip = movement.trips.find((item) => item.id === tripId);
    if (!trip) return;

    const updatedMovement: MovementListItem | null =
      trip.direction === 'outbound'
        ? null
        : {
            ...movement,
            truck: {
              ...movement.truck,
              currentLoc: trip.origin,
            },
            trips: movement.trips.map((item) =>
              item.id === trip.id ? { ...item, status: 'cancelled' } : item,
            ),
          };
    const optimistic = applyOptimisticMovement(movement, updatedMovement);

    void runMovementAction(
      () => cancelTripAction(trip.id),
      trip.direction === 'outbound'
        ? 'Movement canceled and restored to its recorded origin.'
        : 'Trip to the plant canceled; movement remains active.',
      optimistic.rollback,
      () => {
        setConfirmCancelTripId((current) =>
          current === trip.id ? null : current,
        );
        optimistic.onSuccess();
      },
      movement.id,
    );
  }

  function runCancelMovement(movement: MovementListItem) {
    if (pendingMovementIdsRef.current.has(movement.id)) return;
    const reason =
      cancelMovementDraft?.movementId === movement.id
        ? cancelMovementDraft.reason.trim()
        : '';
    if (!reason) return;

    const optimistic = applyOptimisticMovement(movement, null);
    void runMovementAction(
      () => cancelMovementAction(movement.id, { reason }),
      'Movement canceled.',
      optimistic.rollback,
      async () => {
        setCancelMovementDraft((current) =>
          current?.movementId === movement.id ? null : current,
        );
        if (
          useMovementFormDraftStore.getState().completionForm.movementId ===
          movement.id
        ) {
          resetCompletionForm();
        }
        optimistic.onSuccess();
      },
      movement.id,
    );
  }

  function runRestartTrip(movement: MovementListItem, tripId: string) {
    if (pendingMovementIdsRef.current.has(movement.id)) return;
    const previousTrip = movement.trips.find((trip) => trip.id === tripId);
    if (!previousTrip) return;

    const updatedMovement: MovementListItem = {
      ...movement,
      trips: movement.trips.map((trip) =>
        trip.id === previousTrip.id
          ? {
              ...trip,
              status: 'in_transit',
              arrived: false,
              arrivedAt: null,
            }
          : trip,
      ),
    };
    const optimistic = applyOptimisticMovement(movement, updatedMovement);

    void runMovementAction(
      () => restartTripAction(previousTrip.id),
      'Trip restarted.',
      optimistic.rollback,
      optimistic.onSuccess,
      movement.id,
    );
  }

  function openCompletionForm(movement: MovementListItem) {
    setCancelMovementDraft(null);
    updateCompletionForm({
      movementId: movement.id,
      skidId: movement.skidIn?.id ?? '',
      skidSearch: '',
      note: movement.completionNote ?? '',
      skidState: movement.skidIn ? '' : 'empty',
    });
    setReturnableSkids([]);
    setReturnableSkidsError(null);
    setReturnableSkidsLoading(true);
  }

  useEffect(() => {
    let active = true;
    const version = ++requestVersion.current;
    const normalizedSearch = search.trim();

    if (!hasHydrated) return;

    const timeout = window.setTimeout(
      async () => {
        try {
          const movementId = initialMovementIdRef.current;
          const result = await fetchActiveMovements(
            movementId
              ? { limit: PAGE_SIZE, offset: 0, movementId }
              : {
                  limit: PAGE_SIZE,
                  offset,
                  ...(normalizedSearch ? { search: normalizedSearch } : {}),
                  ...(type !== 'all' ? { type } : {}),
                  ...(trackingMode !== 'all' ? { trackingMode } : {}),
                  ...(progressStatus !== 'all' ? { progressStatus } : {}),
                },
          );

          if (!active || version !== requestVersion.current) return;

          if (!result.success) {
            setError(result.error.error);
            return;
          }

          setItems(result.data.items);
          setNextOffset(result.data.nextOffset);
          if (movementId) initialMovementIdRef.current = undefined;
        } catch (caught) {
          if (active && version === requestVersion.current) {
            setError(getErrorMessage(caught));
          }
        } finally {
          if (active && version === requestVersion.current) {
            setLoading(false);
          }
        }
      },
      normalizedSearch ? 250 : 0,
    );

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [
    hasHydrated,
    offset,
    progressStatus,
    retryCount,
    search,
    trackingMode,
    type,
  ]);

  useEffect(() => {
    if (!expandedMovementId && !completionMovementId) return;

    function handleOutsidePointerDown(event: PointerEvent) {
      const card =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-movement-card-id]')
          : null;
      const cardMovementId = card?.dataset.movementCardId;

      if (
        cardMovementId === expandedMovementId ||
        cardMovementId === completionMovementId
      ) {
        return;
      }

      setExpandedMovementId(null);
      resetCompletionForm();
      setConfirmCancelTripId(null);
      setCancelMovementDraft(null);
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () =>
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [completionMovementId, expandedMovementId, resetCompletionForm]);

  useEffect(() => {
    if (!completionMovementId) return;

    let active = true;

    void listReturnableSkidsAction(completionMovementId)
      .then((result) => {
        if (!active) return;
        if (!result.success) {
          setReturnableSkidsError(result.error.error);
          return;
        }
        setReturnableSkids(result.data);
      })
      .catch((caught: unknown) => {
        if (active) {
          setReturnableSkidsError(
            getErrorMessage(caught, 'Could not load skids.'),
          );
        }
      })
      .finally(() => {
        if (active) setReturnableSkidsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [completionMovementId]);

  function changePage(nextPageOffset: number, nextPageNumber: number) {
    requestVersion.current += 1;
    movementViewVersion.current += 1;
    movementListPageRef.current = {
      offset: nextPageOffset,
      pageNumber: nextPageNumber,
    };
    setLoading(true);
    setError(null);
    setItems([]);
    setOffset(nextPageOffset);
    setPageNumber(nextPageNumber);
    setNextOffset(null);
    setExpandedMovementId(null);
    resetCompletionForm();
    setConfirmCancelTripId(null);
    setCancelMovementDraft(null);
  }

  const hasFilters =
    search.trim().length > 0 ||
    type !== 'all' ||
    trackingMode !== 'all' ||
    progressStatus !== 'all';
  const normalizedSkidSearch = completionSkidSearch.trim().toLowerCase();

  return (
    <section
      aria-labelledby="movement-view-title"
      className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-lg shadow-[color-mix(in_srgb,var(--brand)_7%,transparent)] sm:p-6"
    >
      <div className="mb-5 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
          <Activity aria-hidden="true" size={19} />
        </span>
        <div>
          <h2
            id="movement-view-title"
            className="text-xl font-bold tracking-tight"
          >
            Active movements
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Trips that are still underway.
          </p>
        </div>
      </div>

      <SafePackage
        fallback={
          <p role="alert" className="mb-4 text-sm text-[var(--critical)]">
            Close-all-movements controls could not be displayed.
          </p>
        }
      >
        <CloseAllMovementsControl />
      </SafePackage>

      {hydrationError && (
        <p role="alert" className="mb-3 text-sm text-[var(--critical)]">
          {hydrationError}
        </p>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]">
            <SlidersHorizontal aria-hidden="true" size={15} />
          </span>
          <div>
            <h3 className="text-sm font-bold">Filter active trips</h3>
            <p className="text-xs text-[var(--muted)]">
              Search and narrow by movement type, tracking, or status.
            </p>
          </div>
        </div>
        {hasHydrated ? (
          <>
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-[minmax(0,1fr)_10rem_10rem_11rem]">
              <div className="col-span-2 grid gap-1.5 text-sm font-medium xl:col-span-1">
                <label htmlFor="active-movement-search">
                  Truck or customer
                </label>
                <div className="relative">
                  <input
                    id="active-movement-search"
                    type="search"
                    value={search}
                    onChange={(event) => {
                      beginFilterChange();
                      setSearch(event.target.value);
                    }}
                    placeholder="Search movements"
                    className="min-h-10 w-full appearance-none rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)] [&::-webkit-search-cancel-button]:hidden"
                  />
                  {search && (
                    <ClearFieldButton
                      label="Clear search"
                      className="right-1 top-1/2 -translate-y-1/2"
                      onClick={() => {
                        beginFilterChange();
                        setSearch('');
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="grid gap-1.5 text-sm font-medium">
                <label htmlFor="active-movement-type">Type</label>
                <div className="relative">
                  <select
                    id="active-movement-type"
                    value={type}
                    onChange={(event) => {
                      const selected = movementTypeOptions.find(
                        (option) => option.value === event.target.value,
                      );
                      if (selected && selected.value !== type) {
                        beginFilterChange();
                        setType(selected.value);
                      }
                    }}
                    className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm text-[var(--fg)]"
                  >
                    {movementTypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {type !== 'all' && (
                    <ClearFieldButton
                      label="Clear type filter"
                      className="right-1 top-1/2 -translate-y-1/2"
                      onClick={() => {
                        beginFilterChange();
                        setType('all');
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="grid gap-1.5 text-sm font-medium">
                <label htmlFor="active-movement-tracking">Tracking</label>
                <div className="relative">
                  <select
                    id="active-movement-tracking"
                    value={trackingMode}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (
                        (value === 'all' ||
                          value === 'live' ||
                          value === 'manual') &&
                        value !== trackingMode
                      ) {
                        beginFilterChange();
                        setTrackingMode(value);
                      }
                    }}
                    className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm text-[var(--fg)]"
                  >
                    <option value="all">All</option>
                    <option value="live">Live</option>
                    <option value="manual">Manual</option>
                  </select>
                  {trackingMode !== 'all' && (
                    <ClearFieldButton
                      label="Clear tracking filter"
                      className="right-1 top-1/2 -translate-y-1/2"
                      onClick={() => {
                        beginFilterChange();
                        setTrackingMode('all');
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="grid gap-1.5 text-sm font-medium">
                <label htmlFor="active-movement-status">Status</label>
                <div className="relative">
                  <select
                    id="active-movement-status"
                    value={progressStatus}
                    onChange={(event) => {
                      const selected = progressStatusOptions.find(
                        (option) => option.value === event.target.value,
                      );
                      if (selected && selected.value !== progressStatus) {
                        beginFilterChange();
                        setProgressStatus(selected.value);
                      }
                    }}
                    className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm text-[var(--fg)]"
                  >
                    {progressStatusOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {progressStatus !== 'all' && (
                    <ClearFieldButton
                      label="Clear status filter"
                      className="right-1 top-1/2 -translate-y-1/2"
                      onClick={() => {
                        beginFilterChange();
                        setProgressStatus('all');
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  beginFilterChange();
                  setSearch('');
                  setType('all');
                  setTrackingMode('all');
                  setProgressStatus('all');
                }}
                className="mt-3 min-h-9 cursor-pointer rounded-lg border-t border-[var(--border)] px-2 pt-2 text-sm font-semibold text-[var(--brand)] transition-colors hover:bg-[var(--brand-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98]"
              >
                Clear filters
              </button>
            )}
          </>
        ) : (
          <div
            aria-label="Restoring saved filters"
            className="grid grid-cols-2 gap-2 xl:grid-cols-[minmax(0,1fr)_10rem_10rem_11rem]"
          >
            <div className="col-span-2 grid gap-1.5 xl:col-span-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-full" />
            </div>
            {[0, 1, 2].map((item) => (
              <div key={item} className="grid gap-1.5">
                <Skeleton className="h-4 w-14" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        )}
      </div>

      {returnTripError ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--critical)] bg-[var(--card)] px-4 py-3 text-sm"
        >
          <p>{returnTripError}</p>
          <button
            type="button"
            onClick={() => void refreshReturnTripTrucks()}
            className="min-h-9 cursor-pointer rounded-lg border border-[var(--border)] px-3 font-medium hover:bg-[var(--bg)]"
          >
            Try again
          </button>
        </div>
      ) : (
        returnTripTrucks.length > 0 && (
          <section
            aria-labelledby="return-trip-suggestion-title"
            className="mt-4 flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <h3
                id="return-trip-suggestion-title"
                className="text-sm font-semibold"
              >
                Trucks ready to return
              </h3>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {returnTripTrucks.length} truck
                {returnTripTrucks.length === 1 ? ' is' : 's are'} outside the
                plant with no active trip. Start a return trip?
              </p>
            </div>
            <Link
              href="/movements/new?type=pickup"
              className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-medium text-[var(--fg)] transition-colors hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              Set up return trip
            </Link>
          </section>
        )
      )}

      <div className="mt-4 grid gap-2">
        {!hasHydrated || loading ? (
          <ActiveMovementListSkeleton />
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--destructive)]/30 bg-[var(--destructive)]/5 p-4 text-sm"
              >
                <p className="text-[var(--fg)]">{error}</p>
                <button
                  type="button"
                  onClick={() => {
                    beginFilterChange();
                    setRetryCount((count) => count + 1);
                  }}
                  className="mt-2 min-h-9 cursor-pointer rounded-lg px-2 font-medium text-[var(--brand)] hover:bg-[var(--bg)]"
                >
                  Try again
                </button>
              </div>
            )}
            {items.length === 0
              ? !error && (
                  <div
                    aria-live="polite"
                    className="rounded-lg border border-dashed border-[var(--border)] px-4 py-8 text-center"
                  >
                    <h3 className="font-medium">
                      {hasFilters ? 'No results' : 'No movements in progress'}
                    </h3>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {hasFilters
                        ? 'Try adjusting or clearing your filters.'
                        : 'New trips will appear here once they start.'}
                    </p>
                  </div>
                )
              : items.map((movement) => {
                  const progress = getProgress(movement);
                  const progressTrip = getProgressTrip(movement);
                  const completionSkids =
                    movement.skidIn &&
                    !returnableSkids.some(
                      (skid) => skid.id === movement.skidIn?.id,
                    )
                      ? [
                          ...returnableSkids,
                          {
                            id: movement.skidIn.id,
                            skidNum: movement.skidIn.skidNum,
                            locationGroup: 'customer' as const,
                          },
                        ]
                      : returnableSkids;
                  const filteredCompletionSkids = completionSkids.filter(
                    (skid) =>
                      skid.skidNum.toLowerCase().includes(normalizedSkidSearch),
                  );
                  const completionSkidSections = [
                    {
                      key: 'customer',
                      title: 'Recorded at this customer',
                      skids: filteredCompletionSkids.filter(
                        (skid) => skid.locationGroup === 'customer',
                      ),
                    },
                    {
                      key: 'plant',
                      title: 'Already confirmed in plant',
                      skids: filteredCompletionSkids.filter(
                        (skid) => skid.locationGroup === 'plant',
                      ),
                    },
                    {
                      key: 'pending',
                      title: 'Pending location — confirm at plant',
                      skids: filteredCompletionSkids.filter(
                        (skid) => skid.locationGroup === 'pending',
                      ),
                    },
                  ].filter((section) => section.skids.length > 0);
                  const selectedCompletionSkid = completionSkids.find(
                    (skid) => skid.id === completionSkidId,
                  );
                  const isExpanded =
                    expandedMovementId === movement.id ||
                    completionMovementId === movement.id;
                  const hasExistingNote = Boolean(movement.note?.trim());
                  const hasExistingCompletionNote = Boolean(
                    movement.completionNote?.trim(),
                  );
                  const requiresCompletionNote =
                    !completionSkidId &&
                    (movement.type === 'pickup'
                      ? !hasExistingCompletionNote
                      : movement.type === 'dispatch' &&
                        !hasExistingNote &&
                        !hasExistingCompletionNote);
                  const detailsId = `movement-details-${movement.id}`;
                  const summaryStatus =
                    progressTrip?.status === 'in_transit'
                      ? getMovementStatusLabel('in_transit')
                      : progress.label;
                  const routeDescription =
                    progressTrip?.status === 'in_transit'
                      ? `From ${progressTrip.origin} to ${progressTrip.destination}`
                      : `${progress.label}: ${progress.route ?? movement.truck.currentLoc}`;
                  const outboundTrip = getActiveTrip(movement, 'outbound');
                  const inboundTrip = getActiveTrip(movement, 'inbound');
                  const cancelledInboundTrip = movement.trips.find(
                    (trip) =>
                      trip.direction === 'inbound' &&
                      trip.status === 'cancelled',
                  );
                  const canFinishMovement =
                    movement.type === 'dispatch'
                      ? movement.trackingMode === 'manual'
                        ? outboundTrip?.status === 'arrived' &&
                          inboundTrip?.status === 'in_transit'
                        : inboundTrip?.status === 'arrived' &&
                          isAtPlant(movement.truck.currentLoc)
                      : movement.type === 'pickup'
                        ? movement.trackingMode === 'manual'
                          ? inboundTrip?.status === 'in_transit' ||
                            (inboundTrip?.status === 'arrived' &&
                              isAtPlant(movement.truck.currentLoc))
                          : inboundTrip?.status === 'arrived' &&
                            isAtPlant(movement.truck.currentLoc)
                        : false;

                  return (
                    <article
                      key={movement.id}
                      data-movement-card-id={movement.id}
                      className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:p-4"
                    >
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-label={`${movement.truck.truckNum}, ${getMovementTypeLabel(movement.type)}, ${summaryStatus}, ${routeDescription}. ${isExpanded ? 'Hide' : 'Show'} details.`}
                          aria-expanded={isExpanded}
                          aria-controls={detailsId}
                          onClick={() => {
                            if (isExpanded) {
                              setExpandedMovementId(null);
                              resetCompletionForm();
                              setConfirmCancelTripId(null);
                              setCancelMovementDraft(null);
                            } else {
                              setExpandedMovementId(movement.id);
                            }
                          }}
                          className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-start justify-between gap-3 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.99]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3
                                  title={movement.truck.truckNum}
                                  className="truncate text-base font-semibold"
                                >
                                  {movement.truck.truckNum}
                                </h3>
                                <span className="mt-0.5 block text-xs font-medium text-[var(--muted)]">
                                  {getMovementTypeLabel(movement.type)}
                                </span>
                              </div>
                              <span
                                title={summaryStatus}
                                className={`mt-0.5 shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(progressTrip?.status === 'in_transit' ? 'in_transit' : progress.status)}`}
                              >
                                <span className="block max-w-[42vw] truncate text-right sm:max-w-48">
                                  {summaryStatus}
                                </span>
                              </span>
                            </div>
                            {progressTrip?.status === 'in_transit' ? (
                              <div className="mt-3 flex min-w-0 items-center gap-2">
                                <div className="min-w-0 flex-1">
                                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                                    From
                                  </span>
                                  <span className="block truncate text-xs font-medium">
                                    {progressTrip.origin}
                                  </span>
                                </div>
                                <span
                                  aria-hidden="true"
                                  className="flex shrink-0 items-center text-[var(--muted)]"
                                >
                                  <span className="h-px w-4 bg-[var(--border)]" />
                                  <svg
                                    className="h-3.5 w-3.5"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    viewBox="0 0 24 24"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      d="M5 12h14m-6-6 6 6-6 6"
                                    />
                                  </svg>
                                </span>
                                <div className="min-w-0 flex-1 text-right">
                                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                                    To
                                  </span>
                                  <span className="block truncate text-xs font-semibold text-[var(--fg)]">
                                    {progressTrip.destination}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="mt-3 flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className={`h-2 w-2 shrink-0 rounded-full ${
                                    progress.status === 'at_destination' ||
                                    progress.status === 'at_plant'
                                      ? 'bg-[var(--success)]'
                                      : 'bg-[var(--neutral)]'
                                  }`}
                                />
                                <span className="truncate text-sm font-medium">
                                  {progress.route ??
                                    (movement.truck.currentLoc.toLowerCase() ===
                                    'pending'
                                      ? 'Location not available'
                                      : movement.truck.currentLoc ||
                                        'Location not available')}
                                </span>
                              </div>
                            )}
                          </div>
                        </button>

                        {movement.type === 'dispatch' ||
                        movement.type === 'pickup' ? (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={movement.trackingMode === 'live'}
                            aria-label={`Live tracking ${movement.trackingMode === 'live' ? 'on' : 'off'}. Switch to ${movement.trackingMode === 'live' ? 'manual' : 'live'} tracking.`}
                            title={`Switch to ${movement.trackingMode === 'live' ? 'manual' : 'live'} tracking`}
                            disabled={pendingMovementIds.has(movement.id)}
                            onClick={() => {
                              if (
                                pendingMovementIdsRef.current.has(movement.id)
                              ) {
                                return;
                              }
                              const nextMode =
                                movement.trackingMode === 'live'
                                  ? 'manual'
                                  : 'live';
                              const optimistic = applyOptimisticMovement(
                                movement,
                                { ...movement, trackingMode: nextMode },
                              );
                              void runMovementAction(
                                () =>
                                  switchDispatchTrackingModeAction(
                                    movement.id,
                                    { trackingMode: nextMode },
                                  ),
                                `Truck ${movement.truck.truckNum}: Tracking is now ${nextMode}.`,
                                optimistic.rollback,
                                async () => {
                                  if (
                                    useMovementFormDraftStore.getState()
                                      .completionForm.movementId === movement.id
                                  ) {
                                    resetCompletionForm();
                                  }
                                  optimistic.onSuccess();
                                },
                                movement.id,
                              );
                            }}
                            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-2 text-xs font-medium transition-all hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span>
                              {movement.trackingMode === 'live'
                                ? 'Live'
                                : 'Manual'}
                            </span>
                            <span
                              aria-hidden="true"
                              className={`relative h-5 w-9 rounded-full transition-colors ${
                                movement.trackingMode === 'live'
                                  ? 'bg-[var(--brand)]'
                                  : 'bg-[var(--border)]'
                              }`}
                            >
                              <span
                                className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                                  movement.trackingMode === 'live'
                                    ? 'translate-x-0'
                                    : 'translate-x-4'
                                }`}
                              />
                            </span>
                          </button>
                        ) : (
                          <span className="shrink-0 rounded-full bg-[var(--bg)] px-2 py-1 text-[11px] font-medium text-[var(--muted)]">
                            {movement.trackingMode === 'live'
                              ? 'Live'
                              : 'Manual'}
                          </span>
                        )}
                      </div>

                      <div
                        id={detailsId}
                        hidden={!isExpanded}
                        className="mt-2 border-t border-[var(--border)] pt-3"
                      >
                        <dl className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                              Truck number
                            </dt>
                            <dd className="mt-1 break-all text-sm font-semibold">
                              {movement.truck.truckNum}
                            </dd>
                          </div>
                          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                              Truck location
                            </dt>
                            <dd className="mt-1 text-sm">
                              {movement.truck.currentLoc ||
                                'Location not available'}
                            </dd>
                            <LocationFreshness
                              source={movement.truck.locationSource}
                              updatedAt={
                                movement.truck.locationUpdatedAt
                              }
                            />
                          </div>
                          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                              Skid out
                            </dt>
                            <dd className="mt-1 text-sm">
                              {movement.skidOut?.skidNum ?? 'No skid assigned'}
                            </dd>
                          </div>
                          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                              Tracking
                            </dt>
                            <dd className="mt-1 text-sm">
                              {movement.trackingMode === 'live'
                                ? 'Live'
                                : 'Manual'}
                            </dd>
                          </div>
                          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                              Started
                            </dt>
                            <dd className="mt-1 text-sm">
                              <time dateTime={movement.startedAt.toISOString()}>
                                {formatMovementTimestamp(movement.startedAt)}
                              </time>
                            </dd>
                          </div>
                          {movement.closedAt && (
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                              <dt className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                                Finished
                              </dt>
                              <dd className="mt-1 text-sm">
                                <time
                                  dateTime={movement.closedAt.toISOString()}
                                >
                                  {formatMovementTimestamp(movement.closedAt)}
                                </time>
                              </dd>
                            </div>
                          )}
                          {movement.note && (
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] p-3 sm:col-span-2">
                              <dt className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                                Note
                              </dt>
                              <dd className="mt-1 whitespace-pre-wrap text-sm">
                                {movement.note}
                              </dd>
                            </div>
                          )}
                        </dl>

                        {movement.trips.length > 0 && (
                          <div className="mt-4">
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                              Trips
                            </h4>
                            <ol className="mt-2 grid gap-2 sm:grid-cols-2">
                              {movement.trips.map((trip) => (
                                <li
                                  key={trip.id}
                                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
                                >
                                  <div className="flex items-center justify-between gap-2 text-sm font-medium">
                                    <span>
                                      {trip.direction === 'outbound'
                                        ? 'To customer'
                                        : 'To plant'}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(trip.status)}`}
                                    >
                                      {getMovementStatusLabel(trip.status)}
                                    </span>
                                  </div>
                                  <p className="mt-2 text-sm font-medium text-[var(--fg)]">
                                    {getTripRouteLabel(trip)}
                                  </p>
                                  {trip.arrivedAt && (
                                    <p className="mt-1 text-xs text-[var(--muted)]">
                                      Arrived{' '}
                                      <time
                                        dateTime={trip.arrivedAt.toISOString()}
                                      >
                                        {formatMovementTimestamp(
                                          trip.arrivedAt,
                                        )}
                                      </time>
                                    </p>
                                  )}
                                  {trip.status === 'in_transit' && (
                                    <div className="mt-2">
                                      {confirmCancelTripId === trip.id ? (
                                        <div
                                          role="group"
                                          aria-label={`Confirm cancel trip to ${trip.direction === 'outbound' ? 'the customer' : 'the plant'}`}
                                          className="flex flex-wrap items-center gap-2"
                                        >
                                          <span className="text-xs text-[var(--muted)]">
                                            {trip.direction === 'outbound'
                                              ? 'This also cancels the movement and restores the truck and skid to their recorded origin.'
                                              : 'The movement stays active, and this trip can be restarted.'}
                                          </span>
                                          <button
                                            type="button"
                                            disabled={pendingMovementIds.has(
                                              movement.id,
                                            )}
                                            onClick={() =>
                                              runCancelTrip(movement, trip.id)
                                            }
                                            className="min-h-9 cursor-pointer rounded-lg bg-[var(--destructive)] px-3 py-1.5 text-xs font-medium text-white transition-all hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                          >
                                            Yes, cancel trip
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setConfirmCancelTripId(null)
                                            }
                                            className="min-h-9 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium transition-all hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60"
                                          >
                                            Keep trip
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={pendingMovementIds.has(
                                            movement.id,
                                          )}
                                          onClick={() =>
                                            setConfirmCancelTripId(trip.id)
                                          }
                                          className="min-h-9 cursor-pointer rounded-lg border border-[var(--destructive)]/40 px-3 py-1.5 text-xs font-medium text-[var(--destructive)] transition-all hover:bg-[var(--destructive)]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                          Cancel trip
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        {movement.type === 'dispatch' &&
                        outboundTrip?.status === 'in_transit' &&
                        movement.customer ? (
                          <ChangeDispatchDestination
                            movementId={movement.id}
                            currentCustomerId={movement.customer.id}
                            currentDestination={outboundTrip.destination}
                          />
                        ) : null}

                        <div className="mt-5 border-t border-[var(--border)] pt-4">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                            Actions
                          </h4>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {movement.type === 'dispatch' &&
                              movement.trackingMode === 'manual' &&
                              outboundTrip?.status === 'in_transit' && (
                                <button
                                  type="button"
                                  disabled={pendingMovementIds.has(movement.id)}
                                  onClick={() =>
                                    runManualDispatch(
                                      movement,
                                      'arrived_customer',
                                    )
                                  }
                                  className="min-h-10 cursor-pointer rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-medium text-white transition-all hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Arrived at customer
                                </button>
                              )}

                            {movement.type === 'dispatch' &&
                              movement.trackingMode === 'manual' &&
                              outboundTrip?.status === 'arrived' &&
                              !inboundTrip && (
                                <button
                                  type="button"
                                  disabled={pendingMovementIds.has(movement.id)}
                                  onClick={() => {
                                    if (cancelledInboundTrip) {
                                      runRestartTrip(
                                        movement,
                                        cancelledInboundTrip.id,
                                      );
                                    } else {
                                      runManualDispatch(movement, 'returning');
                                    }
                                  }}
                                  className="min-h-10 cursor-pointer rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-medium text-white transition-all hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Start trip back to plant
                                </button>
                              )}

                            {movement.type !== 'dispatch' &&
                              cancelledInboundTrip &&
                              !inboundTrip && (
                                <button
                                  type="button"
                                  disabled={pendingMovementIds.has(movement.id)}
                                  onClick={() =>
                                    runRestartTrip(
                                      movement,
                                      cancelledInboundTrip.id,
                                    )
                                  }
                                  className="min-h-10 cursor-pointer rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-medium text-white transition-all hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Restart trip back to plant
                                </button>
                              )}

                            {movement.type === 'dispatch' ||
                            movement.type === 'pickup' ? (
                              <button
                                type="button"
                                disabled={
                                  pendingMovementIds.has(movement.id) ||
                                  completionMovementId === movement.id ||
                                  !canFinishMovement
                                }
                                onClick={() => openCompletionForm(movement)}
                                className="min-h-10 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-medium transition-all hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Finish movement
                              </button>
                            ) : (
                              <span className="self-center text-sm text-[var(--muted)]">
                                Service and other movements are coming soon.
                              </span>
                            )}
                            {confirmCancelMovementId !== movement.id && (
                              <button
                                type="button"
                                disabled={pendingMovementIds.has(movement.id)}
                                onClick={() => {
                                  resetCompletionForm();
                                  setCancelMovementDraft({
                                    movementId: movement.id,
                                    reason: '',
                                  });
                                }}
                                className="min-h-10 cursor-pointer rounded-lg border border-[var(--destructive)]/40 px-4 py-2 text-sm font-medium text-[var(--destructive)] transition-all hover:bg-[var(--destructive)]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                Cancel movement
                              </button>
                            )}
                          </div>

                          {confirmCancelMovementId === movement.id && (
                            <div
                              role="group"
                              aria-label="Confirm movement cancellation"
                              className="mt-3 grid gap-3 rounded-lg border border-[var(--destructive)]/30 bg-[var(--bg)] p-3 sm:max-w-xl"
                            >
                              <p className="text-sm text-[var(--muted)]">
                                This closes the movement and cancels its
                                remaining trips. Recorded truck and skid
                                locations will not be changed.
                              </p>
                              <div className="grid gap-1.5 text-sm font-medium">
                                <label
                                  htmlFor={`cancel-movement-reason-${movement.id}`}
                                >
                                  Reason for cancellation
                                </label>
                                <div className="relative">
                                  <input
                                    id={`cancel-movement-reason-${movement.id}`}
                                    type="text"
                                    maxLength={500}
                                    value={cancelMovementReason}
                                    onChange={(event) => {
                                      const reason = event.target.value;
                                      setCancelMovementDraft((current) =>
                                        current?.movementId === movement.id
                                          ? { ...current, reason }
                                          : current,
                                      );
                                    }}
                                    placeholder="Enter a reason"
                                    className="min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)]"
                                  />
                                  {cancelMovementReason && (
                                    <ClearFieldButton
                                      label="Clear cancellation reason"
                                      className="right-1 top-1/2 -translate-y-1/2"
                                      onClick={() =>
                                        setCancelMovementDraft((current) =>
                                          current?.movementId === movement.id
                                            ? { ...current, reason: '' }
                                            : current,
                                        )
                                      }
                                    />
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={
                                    pendingMovementIds.has(movement.id) ||
                                    !cancelMovementReason.trim()
                                  }
                                  onClick={() => runCancelMovement(movement)}
                                  className="min-h-9 cursor-pointer rounded-lg bg-[var(--destructive)] px-3 py-1.5 text-sm font-medium text-white transition-all hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Confirm cancellation
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancelMovementDraft((current) =>
                                      current?.movementId === movement.id
                                        ? null
                                        : current,
                                    );
                                  }}
                                  className="min-h-9 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm font-medium transition-all hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Keep movement
                                </button>
                              </div>
                            </div>
                          )}

                          {movement.type === 'dispatch' &&
                            movement.trackingMode === 'manual' &&
                            inboundTrip?.status === 'in_transit' && (
                              <p className="mt-2 text-xs text-[var(--muted)]">
                                Finish this movement when the truck reaches the
                                plant.
                              </p>
                            )}
                          {movement.type === 'dispatch' &&
                            movement.trackingMode === 'live' && (
                              <p className="mt-2 text-xs text-[var(--muted)]">
                                You can finish this movement after the truck
                                reaches the plant.
                              </p>
                            )}
                          {movement.type === 'pickup' &&
                            movement.trackingMode === 'manual' &&
                            inboundTrip?.status === 'in_transit' && (
                              <p className="mt-2 text-xs text-[var(--muted)]">
                                Finish this movement when the truck reaches the
                                plant.
                              </p>
                            )}
                          {movement.type === 'pickup' &&
                            movement.trackingMode === 'live' &&
                            !isAtPlant(movement.truck.currentLoc) && (
                              <p className="mt-2 text-xs text-[var(--muted)]">
                                You can finish this movement when the truck
                                reaches the plant.
                              </p>
                            )}

                          {completionMovementId === movement.id && (
                            <form
                              className="mt-4 grid gap-3 rounded-lg bg-[var(--bg)] p-4 sm:max-w-xl"
                              onSubmit={(event) => {
                                event.preventDefault();
                                if (
                                  pendingMovementIdsRef.current.has(movement.id)
                                ) {
                                  return;
                                }
                                if (completionSkidId && !completionSkidState) {
                                  notify(
                                    'error',
                                    'Choose whether the skid is empty or loaded.',
                                  );
                                  return;
                                }
                                if (
                                  (movement.type === 'dispatch' ||
                                    movement.type === 'pickup') &&
                                  !completionSkidId &&
                                  !completionNote.trim() &&
                                  !hasExistingCompletionNote &&
                                  (movement.type === 'pickup' ||
                                    !hasExistingNote)
                                ) {
                                  notify(
                                    'error',
                                    movement.type === 'pickup'
                                      ? 'Add a reason when no skid is recorded for the return.'
                                      : 'Choose a skid coming back, or add a note.',
                                  );
                                  return;
                                }

                                const optimistic = applyOptimisticMovement(
                                  movement,
                                  null,
                                );
                                void runMovementAction(
                                  () =>
                                    completeMovementAction(movement.id, {
                                      skidIdIn: completionSkidId || null,
                                      note: completionNote.trim() || null,
                                      skidInState:
                                        completionSkidState || 'empty',
                                    }),
                                  'Movement finished.',
                                  optimistic.rollback,
                                  async () => {
                                    if (
                                      useMovementFormDraftStore.getState()
                                        .completionForm.movementId ===
                                      movement.id
                                    ) {
                                      resetCompletionForm();
                                    }
                                    await optimistic.onSuccess();
                                  },
                                  movement.id,
                                );
                              }}
                            >
                              <h5 className="font-medium">Finish movement</h5>
                              <div className="grid gap-1.5 text-sm font-medium">
                                <label
                                  htmlFor={`completion-skid-search-${movement.id}`}
                                >
                                  Search skids
                                </label>
                                <div className="relative">
                                  <input
                                    id={`completion-skid-search-${movement.id}`}
                                    type="search"
                                    value={completionSkidSearch}
                                    onChange={(event) =>
                                      setCompletionSkidSearch(
                                        event.target.value,
                                      )
                                    }
                                    placeholder="Search skids"
                                    className="min-h-10 w-full appearance-none rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm font-normal text-[var(--fg)] placeholder:text-[var(--muted)] [&::-webkit-search-cancel-button]:hidden"
                                  />
                                  {completionSkidSearch && (
                                    <ClearFieldButton
                                      label="Clear skid search"
                                      className="right-1 top-1/2 -translate-y-1/2"
                                      onClick={() =>
                                        setCompletionSkidSearch('')
                                      }
                                    />
                                  )}
                                </div>
                                {normalizedSkidSearch && (
                                  <div
                                    aria-live="polite"
                                    className="max-h-40 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--input-bg)] p-1"
                                  >
                                    {filteredCompletionSkids.length > 0 ? (
                                      <div className="grid gap-2">
                                        {completionSkidSections.map(
                                          (section, sectionIndex) => (
                                            <section
                                              key={section.key}
                                              className={
                                                sectionIndex > 0
                                                  ? 'border-t border-[var(--border)] pt-2'
                                                  : ''
                                              }
                                            >
                                              <h6 className="px-3 py-1 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                                                {section.title}
                                              </h6>
                                              {section.key === 'pending' && (
                                                <p className="px-3 pb-1 text-xs text-[var(--muted)]">
                                                  These skids will be recorded
                                                  in the plant when you finish
                                                  the return.
                                                </p>
                                              )}
                                              <ul className="grid gap-1">
                                                {section.skids.map((skid) => {
                                                  const isAlreadyRecordedSkid =
                                                    movement.skidIn?.id ===
                                                      skid.id &&
                                                    !returnableSkids.some(
                                                      (returnableSkid) =>
                                                        returnableSkid.id ===
                                                        skid.id,
                                                    );

                                                  return (
                                                    <li key={skid.id}>
                                                      <button
                                                        type="button"
                                                        aria-pressed={
                                                          completionSkidId ===
                                                          skid.id
                                                        }
                                                        onClick={() => {
                                                          setCompletionSkidId(
                                                            skid.id,
                                                          );
                                                          setCompletionSkidState(
                                                            '',
                                                          );
                                                          setCompletionSkidSearch(
                                                            '',
                                                          );
                                                        }}
                                                        className="min-h-11 w-full cursor-pointer rounded-md px-3 py-1.5 text-left text-sm font-normal text-[var(--fg)] hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                                      >
                                                        {isAlreadyRecordedSkid
                                                          ? `Already recorded skid: ${skid.skidNum}`
                                                          : skid.skidNum}
                                                      </button>
                                                    </li>
                                                  );
                                                })}
                                              </ul>
                                            </section>
                                          ),
                                        )}
                                      </div>
                                    ) : (
                                      <p className="px-3 py-2 text-sm font-normal text-[var(--muted)]">
                                        No skids match your search.
                                      </p>
                                    )}
                                  </div>
                                )}
                                <label
                                  htmlFor={`completion-skid-${movement.id}`}
                                >
                                  Skid in
                                </label>
                                <div className="relative">
                                  <select
                                    id={`completion-skid-${movement.id}`}
                                    value={completionSkidId}
                                    onChange={(event) => {
                                      const value = event.target.value;
                                      setCompletionSkidId(value);
                                      setCompletionSkidState(
                                        value ? '' : 'empty',
                                      );
                                    }}
                                    className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm font-normal text-[var(--fg)]"
                                  >
                                    <option value="">
                                      No skid is coming back — add a reason
                                    </option>
                                    {completionSkidSections.map((section) => (
                                      <optgroup
                                        key={section.key}
                                        label={section.title}
                                      >
                                        {section.skids.map((skid) => (
                                          <option key={skid.id} value={skid.id}>
                                            {movement.skidIn?.id === skid.id &&
                                            !returnableSkids.some(
                                              (returnableSkid) =>
                                                returnableSkid.id === skid.id,
                                            )
                                              ? `Already recorded skid: ${skid.skidNum}`
                                              : skid.skidNum}
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))}
                                  </select>
                                  {completionSkidId && (
                                    <ClearFieldButton
                                      label="Clear skid selection"
                                      className="right-1 top-1/2 -translate-y-1/2"
                                      onClick={() => {
                                        setCompletionSkidId('');
                                        setCompletionSkidState('empty');
                                      }}
                                    />
                                  )}
                                </div>
                                {selectedCompletionSkid?.locationGroup ===
                                  'pending' && (
                                  <p className="text-xs text-[var(--muted)]">
                                    This skid will be recorded at GASTECH PLANT
                                    when you finish the return.
                                  </p>
                                )}
                              </div>
                              {returnableSkidsLoading && (
                                <p
                                  aria-live="polite"
                                  className="text-xs text-[var(--muted)]"
                                >
                                  Loading skids…
                                </p>
                              )}
                              {returnableSkidsError && (
                                <p
                                  role="alert"
                                  className="text-xs text-[var(--destructive)]"
                                >
                                  {returnableSkidsError} You can still add a
                                  return note.
                                </p>
                              )}
                              {!returnableSkidsLoading &&
                                !returnableSkidsError &&
                                filteredCompletionSkids.length === 0 && (
                                  <p className="text-xs text-[var(--muted)]">
                                    {normalizedSkidSearch
                                      ? 'No skids match your search.'
                                      : 'No returnable skids are available.'}{' '}
                                    Add a reason note if none is coming back.
                                  </p>
                                )}
                              {completionSkidId ? (
                                <div className="grid gap-1.5 text-sm font-medium">
                                  <label
                                    htmlFor={`completion-skid-state-${movement.id}`}
                                  >
                                    Skid state
                                  </label>
                                  <div className="relative">
                                    <select
                                      id={`completion-skid-state-${movement.id}`}
                                      required
                                      value={completionSkidState}
                                      onChange={(event) => {
                                        const value = event.target.value;
                                        if (
                                          value === '' ||
                                          value === 'empty' ||
                                          value === 'loaded'
                                        ) {
                                          setCompletionSkidState(value);
                                        }
                                      }}
                                      className="min-h-10 w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 pr-10 text-sm font-normal text-[var(--fg)]"
                                    >
                                      <option value="">
                                        Choose the skid state
                                      </option>
                                      <option value="empty">Empty</option>
                                      <option value="loaded">Loaded</option>
                                    </select>
                                    {completionSkidState && (
                                      <ClearFieldButton
                                        label="Clear skid state"
                                        className="right-1 top-1/2 -translate-y-1/2"
                                        onClick={() =>
                                          setCompletionSkidState('')
                                        }
                                      />
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <p className="text-sm text-[var(--muted)]">
                                  {movement.type === 'pickup'
                                    ? 'Choose a returned skid, or explain why no skid is coming back.'
                                    : 'Choose the skid coming back to the plant, or add a note if none is coming back.'}
                                </p>
                              )}
                              <div className="grid gap-1.5 text-sm font-medium">
                                <label
                                  htmlFor={`completion-note-${movement.id}`}
                                >
                                  {movement.type === 'pickup' &&
                                  !completionSkidId
                                    ? 'Reason no skid is returning'
                                    : 'Note about this return'}
                                  {requiresCompletionNote
                                    ? ' (required)'
                                    : ' (optional)'}
                                </label>
                                <div className="relative">
                                  <textarea
                                    id={`completion-note-${movement.id}`}
                                    value={completionNote}
                                    onChange={(event) =>
                                      setCompletionNote(event.target.value)
                                    }
                                    placeholder={
                                      movement.type === 'pickup' &&
                                      !completionSkidId
                                        ? 'Explain why no skid is returning'
                                        : 'Add a note about this return'
                                    }
                                    required={requiresCompletionNote}
                                    rows={3}
                                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 pr-10 text-sm font-normal text-[var(--fg)]"
                                  />
                                  {completionNote && (
                                    <ClearFieldButton
                                      label="Clear return note"
                                      className="right-1 top-1"
                                      onClick={() => setCompletionNote('')}
                                    />
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="submit"
                                  disabled={pendingMovementIds.has(movement.id)}
                                  className="min-h-10 cursor-pointer rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-medium text-white transition-all hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Finish movement
                                </button>
                                <button
                                  type="button"
                                  onClick={resetCompletionForm}
                                  className="min-h-10 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-medium transition-all hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  Keep movement active
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
          </>
        )}
      </div>

      {items.length > 0 && !loading && !error && (
        <nav
          aria-label="Active movement pages"
          className="mt-5 flex items-center justify-between gap-3"
        >
          <button
            type="button"
            onClick={() =>
              changePage(
                Math.max(0, offset - PAGE_SIZE),
                Math.max(1, pageNumber - 1),
              )
            }
            disabled={offset === 0}
            className="min-h-10 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-medium transition-all duration-100 hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Previous
          </button>
          <span aria-live="polite" className="text-sm text-[var(--muted)]">
            Page {pageNumber}
          </span>
          <button
            type="button"
            onClick={() => {
              if (nextOffset !== null) {
                changePage(nextOffset, pageNumber + 1);
              }
            }}
            disabled={nextOffset === null}
            className="min-h-10 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-medium transition-all duration-100 hover:bg-[var(--bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
