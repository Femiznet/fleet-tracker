'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type PlantStatusTab = 'overview' | 'assets' | 'report';
export type SkidStateFilter =
  'all' | 'loading' | 'on_hold' | 'loaded' | 'empty';
export type SkidConditionFilter = 'all' | 'washing' | 'maintenance' | 'new';
export type TruckStatusFilter = 'all' | 'available' | 'standby' | 'maintenance';
export type MovementStatusFilter = 'all' | 'in_transit' | 'returning';
export type BoardKind = 'all' | 'company' | 'customer' | 'truck';
export type AssetCategory =
  'company' | 'customer' | 'truck' | 'in_transit' | 'returning';

export type MetricValues = {
  inletPressureBar: string;
  loadingPressureBar: string;
};
export type CompressorEntry = { number: number; on: boolean; note: string };
export type ExtraField = { id: string; name: string; value: string };
export type ExtraEntry = {
  id: string;
  header: string;
  fields: ExtraField[];
};

export type PlantStatusReportDraft = {
  initialized: boolean;
  officers: string;
  metrics: MetricValues;
  compressors: CompressorEntry[];
  extraEntries: ExtraEntry[];
  reportNotes: string;
  reportDirty: boolean;
  extraFieldPage: number;
  extraFieldPageSize: number;
};

export type PlantStatusAssetFilters = {
  boardSearch: string;
  boardKind: BoardKind;
  skidState: SkidStateFilter;
  skidCondition: SkidConditionFilter;
  truckStatus: TruckStatusFilter;
  movementStatus: MovementStatusFilter;
};

export type PlantStatusCustomerDraft = {
  skidNum: string;
  name: string;
  nameWasEdited: boolean;
};

type PersistedPlantStatusDrafts = {
  activeTab: PlantStatusTab;
  reportDraft: PlantStatusReportDraft;
  assetFilters: PlantStatusAssetFilters;
  customerDraft: PlantStatusCustomerDraft;
  openAssetCategory: AssetCategory | null;
  assetPage: number;
  assetPageSize: number;
};

type PlantStatusDraftStore = PersistedPlantStatusDrafts & {
  hasHydrated: boolean;
  hydrationError: string | null;
  setHasHydrated: (hasHydrated: boolean) => void;
  setHydrationError: (message: string | null) => void;
  setActiveTab: (activeTab: PlantStatusTab) => void;
  initializeReportDraft: (
    draft: Omit<
      PlantStatusReportDraft,
      'initialized' | 'reportDirty' | 'extraFieldPage' | 'extraFieldPageSize'
    >,
  ) => void;
  updateReportDraft: (updates: Partial<PlantStatusReportDraft>) => void;
  setMetrics: (
    updater: MetricValues | ((previous: MetricValues) => MetricValues),
  ) => void;
  setCompressors: (
    updater:
      CompressorEntry[] | ((previous: CompressorEntry[]) => CompressorEntry[]),
  ) => void;
  setExtraEntries: (
    updater: ExtraEntry[] | ((previous: ExtraEntry[]) => ExtraEntry[]),
  ) => void;
  setAssetFilters: (updates: Partial<PlantStatusAssetFilters>) => void;
  setCustomerDraft: (updates: Partial<PlantStatusCustomerDraft>) => void;
  setOpenAssetCategory: (category: AssetCategory | null) => void;
  setAssetPage: (page: number) => void;
  setAssetPageSize: (pageSize: number) => void;
  resetAssetPage: () => void;
  setExtraFieldPage: (page: number) => void;
  setExtraFieldPageSize: (pageSize: number) => void;
};

const initialReportDraft: PlantStatusReportDraft = {
  initialized: false,
  officers: '',
  metrics: { inletPressureBar: '', loadingPressureBar: '' },
  compressors: [],
  extraEntries: [],
  reportNotes: '',
  reportDirty: false,
  extraFieldPage: 1,
  extraFieldPageSize: 5,
};

const initialAssetPage = 1;
const initialAssetPageSize = 12;

const initialAssetFilters: PlantStatusAssetFilters = {
  boardSearch: '',
  boardKind: 'all',
  skidState: 'all',
  skidCondition: 'all',
  truckStatus: 'all',
  movementStatus: 'all',
};

let nextDraftId = 0;

export function createPlantStatusDraftId() {
  return `${Date.now()}-${++nextDraftId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function migrateReportEntries(value: unknown): ExtraEntry[] {
  if (!Array.isArray(value)) return [];
  if (
    value.every(
      (entry) =>
        isRecord(entry) &&
        typeof entry.id === 'string' &&
        Array.isArray(entry.fields),
    )
  ) {
    return value as ExtraEntry[];
  }

  const groups = new Map<string, ExtraEntry>();
  value.forEach((entry, index) => {
    if (
      !isRecord(entry) ||
      typeof entry.name !== 'string' ||
      typeof entry.value !== 'string'
    ) {
      return;
    }

    const header = typeof entry.header === 'string' ? entry.header : '';
    const key = header.trim().toLocaleUpperCase();
    let group = groups.get(key);
    if (!group) {
      group = {
        id: `migrated-section-${index}`,
        header,
        fields: [],
      };
      groups.set(key, group);
    }
    group.fields.push({
      id: `migrated-field-${index}`,
      name: entry.name,
      value: entry.value,
    });
  });
  return [...groups.values()];
}

function resolveUpdater<T>(value: T | ((previous: T) => T), previous: T): T {
  return typeof value === 'function'
    ? (value as (previous: T) => T)(previous)
    : value;
}

export const usePlantStatusDraftStore = create<PlantStatusDraftStore>()(
  persist<PlantStatusDraftStore, [], [], PersistedPlantStatusDrafts>(
    (set) => ({
      activeTab: 'overview',
      reportDraft: initialReportDraft,
      assetFilters: {
        ...initialAssetFilters,
      },
      customerDraft: { skidNum: '', name: '', nameWasEdited: false },
      openAssetCategory: null,
      assetPage: initialAssetPage,
      assetPageSize: initialAssetPageSize,
      hasHydrated: false,
      hydrationError: null,
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
      setHydrationError: (hydrationError) => set({ hydrationError }),
      setActiveTab: (activeTab) => set({ activeTab }),
      initializeReportDraft: (draft) =>
        set((state) => ({
          reportDraft: state.reportDraft.initialized
            ? state.reportDraft
            : { ...state.reportDraft, ...draft, initialized: true },
        })),
      updateReportDraft: (updates) =>
        set((state) => ({
          reportDraft: { ...state.reportDraft, ...updates },
        })),
      setMetrics: (updater) =>
        set((state) => ({
          reportDraft: {
            ...state.reportDraft,
            metrics: resolveUpdater(updater, state.reportDraft.metrics),
          },
        })),
      setCompressors: (updater) =>
        set((state) => ({
          reportDraft: {
            ...state.reportDraft,
            compressors: resolveUpdater(updater, state.reportDraft.compressors),
          },
        })),
      setExtraEntries: (updater) =>
        set((state) => ({
          reportDraft: {
            ...state.reportDraft,
            extraEntries: resolveUpdater(
              updater,
              state.reportDraft.extraEntries,
            ),
          },
        })),
      setAssetFilters: (updates) =>
        set((state) => ({
          assetFilters: { ...state.assetFilters, ...updates },
        })),
      setCustomerDraft: (updates) =>
        set((state) => ({
          customerDraft: { ...state.customerDraft, ...updates },
        })),
      setOpenAssetCategory: (openAssetCategory) => set({ openAssetCategory }),
      setAssetPage: (assetPage) => set({ assetPage }),
      setAssetPageSize: (assetPageSize) =>
        set({ assetPageSize, assetPage: initialAssetPage }),
      resetAssetPage: () => set({ assetPage: initialAssetPage }),
      setExtraFieldPage: (extraFieldPage) =>
        set((state) => ({
          reportDraft: {
            ...state.reportDraft,
            extraFieldPage,
          },
        })),
      setExtraFieldPageSize: (extraFieldPageSize) =>
        set((state) => ({
          reportDraft: {
            ...state.reportDraft,
            extraFieldPageSize,
            extraFieldPage: 1,
          },
        })),
    }),
    {
      name: 'fleet-tracker:plant-status-drafts',
      version: 5,
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
      migrate: (persistedState) => {
        if (!isRecord(persistedState)) {
          return {
            activeTab: 'overview',
            reportDraft: initialReportDraft,
            assetFilters: initialAssetFilters,
            customerDraft: { skidNum: '', name: '', nameWasEdited: false },
            openAssetCategory: null,
            assetPage: initialAssetPage,
            assetPageSize: initialAssetPageSize,
          };
        }

        const persistedFilters = isRecord(persistedState.assetFilters)
          ? persistedState.assetFilters
          : {};
        const previousBoardFilter = persistedFilters.boardFilter;
        const normalizedFilters = { ...persistedFilters };
        delete normalizedFilters.boardFilter;
        const reportDraft = isRecord(persistedState.reportDraft)
          ? persistedState.reportDraft
          : {};
        const oldStatusFilters =
          typeof previousBoardFilter === 'string'
            ? {
                skidState:
                  previousBoardFilter === 'loading' ||
                  previousBoardFilter === 'on_hold' ||
                  previousBoardFilter === 'loaded' ||
                  previousBoardFilter === 'empty'
                    ? previousBoardFilter
                    : 'all',
                skidCondition:
                  previousBoardFilter === 'washing' ||
                  previousBoardFilter === 'new' ||
                  (previousBoardFilter === 'maintenance' &&
                    persistedFilters.boardKind !== 'truck')
                    ? previousBoardFilter
                    : 'all',
                truckStatus:
                  previousBoardFilter === 'available' ||
                  previousBoardFilter === 'standby' ||
                  (previousBoardFilter === 'maintenance' &&
                    (persistedFilters.boardKind === 'truck' ||
                      persistedFilters.boardKind === 'all'))
                    ? previousBoardFilter
                    : 'all',
                movementStatus:
                  previousBoardFilter === 'in_transit' ||
                  previousBoardFilter === 'returning'
                    ? previousBoardFilter
                    : 'all',
              }
            : {};

        return {
          activeTab:
            persistedState.activeTab === 'assets' ||
            persistedState.activeTab === 'report'
              ? persistedState.activeTab
              : 'overview',
          reportDraft: {
            ...initialReportDraft,
            ...reportDraft,
            extraEntries: migrateReportEntries(reportDraft.extraEntries),
          } as PlantStatusReportDraft,
          assetFilters: {
            ...initialAssetFilters,
            ...normalizedFilters,
            ...oldStatusFilters,
          } as PlantStatusAssetFilters,
          customerDraft: {
            skidNum:
              isRecord(persistedState.customerDraft) &&
              typeof persistedState.customerDraft.skidNum === 'string'
                ? persistedState.customerDraft.skidNum
                : '',
            name:
              isRecord(persistedState.customerDraft) &&
              typeof persistedState.customerDraft.name === 'string'
                ? persistedState.customerDraft.name
                : '',
            nameWasEdited:
              isRecord(persistedState.customerDraft) &&
              persistedState.customerDraft.nameWasEdited === true,
          },
          openAssetCategory:
            persistedState.openAssetCategory === 'company' ||
            persistedState.openAssetCategory === 'customer' ||
            persistedState.openAssetCategory === 'truck' ||
            persistedState.openAssetCategory === 'in_transit' ||
            persistedState.openAssetCategory === 'returning'
              ? persistedState.openAssetCategory
              : null,
          assetPage: initialAssetPage,
          assetPageSize: initialAssetPageSize,
        };
      },
      partialize: ({
        activeTab,
        reportDraft,
        assetFilters,
        customerDraft,
        openAssetCategory,
        assetPage,
        assetPageSize,
      }) => ({
        activeTab,
        reportDraft,
        assetFilters,
        customerDraft,
        openAssetCategory,
        assetPage,
        assetPageSize,
      }),
      onRehydrateStorage: () => (state, error) => {
        state?.setHasHydrated(true);
        if (error) {
          state?.setHydrationError(
            'Saved Plant Status inputs could not be restored. Your current entries may be lost if you refresh.',
          );
        }
      },
    },
  ),
);

export function usePlantStatusDraftHydration() {
  const hasHydrated = usePlantStatusDraftStore((state) => state.hasHydrated);

  useEffect(() => {
    if (usePlantStatusDraftStore.persist.hasHydrated()) {
      usePlantStatusDraftStore.getState().setHasHydrated(true);
      return;
    }

    void usePlantStatusDraftStore.persist.rehydrate().catch(() => {
      usePlantStatusDraftStore
        .getState()
        .setHydrationError(
          'Saved Plant Status inputs could not be restored. Your current entries may be lost if you refresh.',
        );
      usePlantStatusDraftStore.getState().setHasHydrated(true);
    });
  }, []);

  return hasHydrated;
}
