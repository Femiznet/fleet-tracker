'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ReturnLocationFilter =
  | 'all'
  | 'geofences'
  | 'customer'
  | 'service'
  | 'other-geofences'
  | 'other-locations';
export type MovementTypeFilter =
  'all' | 'dispatch' | 'service' | 'others' | 'pickup';
export type TrackingModeFilter = 'all' | 'live' | 'manual';
export type MovementProgressStatus =
  'in_transit' | 'at_destination' | 'at_plant' | 'other';
export type HistoryStatusFilter = 'all' | 'completed' | 'cancelled';
export type NewMovementType = 'dispatch' | 'service' | 'others' | 'pickup';

export type DispatchFormDraft = {
  truckId: string;
  truckQuery: string;
  customerId: string;
  customerQuery: string;
  skidId: string;
  skidQuery: string;
  trackingLive: boolean;
  note: string;
};

export type ReturnFormDraft = {
  selectedTruckId: string;
  truckQuery: string;
  note: string;
  locationFilter: ReturnLocationFilter;
};

export type ActiveMovementFilters = {
  search: string;
  type: MovementTypeFilter;
  trackingMode: TrackingModeFilter;
  progressStatus: 'all' | MovementProgressStatus;
};

export type CompletionFormDraft = {
  movementId: string | null;
  skidId: string;
  skidSearch: string;
  note: string;
  skidState: 'empty' | 'loaded' | '';
};

export type HistoryFilters = {
  search: string;
  truckId: string;
  type: MovementTypeFilter;
  status: HistoryStatusFilter;
  fromDate: string;
  toDate: string;
};

export const emptyDispatchFormDraft: DispatchFormDraft = {
  truckId: '',
  truckQuery: '',
  customerId: '',
  customerQuery: '',
  skidId: '',
  skidQuery: '',
  trackingLive: true,
  note: '',
};

const emptyReturnFormDraft: ReturnFormDraft = {
  selectedTruckId: '',
  truckQuery: '',
  note: '',
  locationFilter: 'all',
};

const emptyActiveMovementFilters: ActiveMovementFilters = {
  search: '',
  type: 'all',
  trackingMode: 'all',
  progressStatus: 'all',
};

const emptyCompletionFormDraft: CompletionFormDraft = {
  movementId: null,
  skidId: '',
  skidSearch: '',
  note: '',
  skidState: '',
};

const emptyHistoryFilters: HistoryFilters = {
  search: '',
  truckId: '',
  type: 'all',
  status: 'all',
  fromDate: '',
  toDate: '',
};

type PersistedMovementFormDrafts = {
  newMovementType: NewMovementType;
  dispatchForm: DispatchFormDraft;
  returnForm: ReturnFormDraft;
  activeFilters: ActiveMovementFilters;
  completionForm: CompletionFormDraft;
  historyFilters: HistoryFilters;
};

type MovementFormDraftStore = PersistedMovementFormDrafts & {
  hasHydrated: boolean;
  hydrationError: string | null;
  updateDispatchForm: (
    updater: (previous: DispatchFormDraft) => DispatchFormDraft,
  ) => void;
  updateReturnForm: (updates: Partial<ReturnFormDraft>) => void;
  updateActiveFilters: (updates: Partial<ActiveMovementFilters>) => void;
  updateCompletionForm: (updates: Partial<CompletionFormDraft>) => void;
  updateHistoryFilters: (updates: Partial<HistoryFilters>) => void;
  setNewMovementType: (type: NewMovementType) => void;
  resetCompletionForm: () => void;
  setHasHydrated: (hasHydrated: boolean) => void;
  setHydrationError: (message: string | null) => void;
};

export const useMovementFormDraftStore = create<MovementFormDraftStore>()(
  persist<MovementFormDraftStore, [], [], PersistedMovementFormDrafts>(
    (set) => ({
      newMovementType: 'dispatch',
      dispatchForm: emptyDispatchFormDraft,
      returnForm: emptyReturnFormDraft,
      activeFilters: emptyActiveMovementFilters,
      completionForm: emptyCompletionFormDraft,
      historyFilters: emptyHistoryFilters,
      hasHydrated: false,
      hydrationError: null,
      updateDispatchForm: (updater) =>
        set((state) => ({ dispatchForm: updater(state.dispatchForm) })),
      updateReturnForm: (updates) =>
        set((state) => ({
          returnForm: { ...state.returnForm, ...updates },
        })),
      updateActiveFilters: (updates) =>
        set((state) => ({
          activeFilters: { ...state.activeFilters, ...updates },
        })),
      updateCompletionForm: (updates) =>
        set((state) => ({
          completionForm: { ...state.completionForm, ...updates },
        })),
      updateHistoryFilters: (updates) =>
        set((state) => ({
          historyFilters: { ...state.historyFilters, ...updates },
        })),
      setNewMovementType: (newMovementType) => set({ newMovementType }),
      resetCompletionForm: () =>
        set({ completionForm: emptyCompletionFormDraft }),
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
      setHydrationError: (hydrationError) => set({ hydrationError }),
    }),
    {
      name: 'fleet-tracker:movement-form-drafts',
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
      partialize: ({
        newMovementType,
        dispatchForm,
        returnForm,
        activeFilters,
        completionForm,
        historyFilters,
      }) => ({
        newMovementType,
        dispatchForm,
        returnForm,
        activeFilters,
        completionForm,
        historyFilters,
      }),
      onRehydrateStorage: () => (state, error) => {
        state?.setHasHydrated(true);
        if (error) {
          state?.setHydrationError(
            'Saved form values could not be restored. Your current entries may be lost if you refresh.',
          );
        }
      },
    },
  ),
);

function migrateLegacyDispatchDraft() {
  const legacyKey = 'fleet-tracker:dispatch-form-draft';
  const storageKey = 'fleet-tracker:movement-form-drafts';
  const legacyDraft = sessionStorage.getItem(legacyKey);
  if (!legacyDraft) return;
  if (sessionStorage.getItem(storageKey)) {
    sessionStorage.removeItem(legacyKey);
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(legacyDraft);
  } catch {
    useMovementFormDraftStore
      .getState()
      .setHydrationError(
        'Saved form values could not be restored. Your current entries may be lost if you refresh.',
      );
    return;
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('truckId' in parsed) ||
    typeof parsed.truckId !== 'string' ||
    !('customerId' in parsed) ||
    typeof parsed.customerId !== 'string' ||
    !('skidId' in parsed) ||
    typeof parsed.skidId !== 'string' ||
    !('trackingLive' in parsed) ||
    typeof parsed.trackingLive !== 'boolean' ||
    !('note' in parsed) ||
    typeof parsed.note !== 'string'
  ) {
    useMovementFormDraftStore
      .getState()
      .setHydrationError(
        'Saved form values could not be restored. Your current entries may be lost if you refresh.',
      );
    return;
  }

  useMovementFormDraftStore.setState({
    dispatchForm: {
      ...emptyDispatchFormDraft,
      truckId: parsed.truckId,
      customerId: parsed.customerId,
      skidId: parsed.skidId,
      trackingLive: parsed.trackingLive,
      note: parsed.note,
    },
  });
  sessionStorage.removeItem(legacyKey);
}

export function useMovementFormDraftHydration() {
  const hasHydrated = useMovementFormDraftStore((state) => state.hasHydrated);

  useEffect(() => {
    if (useMovementFormDraftStore.persist.hasHydrated()) {
      useMovementFormDraftStore.getState().setHasHydrated(true);
      return;
    }

    void (async () => {
      try {
        migrateLegacyDispatchDraft();
        await useMovementFormDraftStore.persist.rehydrate();
        if (!useMovementFormDraftStore.getState().hasHydrated) {
          useMovementFormDraftStore
            .getState()
            .setHydrationError(
              'Saved form values could not be restored. Your current entries may be lost if you refresh.',
            );
          useMovementFormDraftStore.getState().setHasHydrated(true);
        }
      } catch {
        useMovementFormDraftStore
          .getState()
          .setHydrationError(
            'Saved form values could not be restored. Your current entries may be lost if you refresh.',
          );
        useMovementFormDraftStore.getState().setHasHydrated(true);
      }
    })();
  }, []);

  return hasHydrated;
}
