'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type PlantStatusTab = 'overview' | 'assets' | 'report';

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

export type PlantStatusCustomerDraft = {
  skidNum: string;
  name: string;
  nameWasEdited: boolean;
  state: 'empty' | 'loading' | 'loaded' | 'on_hold';
};

type PersistedPlantStatusDrafts = {
  activeTab: PlantStatusTab;
  reportDraft: PlantStatusReportDraft;
  customerDraft: PlantStatusCustomerDraft;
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
  setCustomerDraft: (updates: Partial<PlantStatusCustomerDraft>) => void;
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
      customerDraft: {
        skidNum: '',
        name: '',
        nameWasEdited: false,
        state: 'empty',
      },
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
      setCustomerDraft: (updates) =>
        set((state) => ({
          customerDraft: { ...state.customerDraft, ...updates },
        })),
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
      version: 6,
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
      migrate: (persistedState) => {
        if (!isRecord(persistedState)) {
          return {
            activeTab: 'overview',
            reportDraft: initialReportDraft,
            customerDraft: {
              skidNum: '',
              name: '',
              nameWasEdited: false,
              state: 'empty',
            },
          };
        }

        const reportDraft = isRecord(persistedState.reportDraft)
          ? persistedState.reportDraft
          : {};
        const customerDraft = isRecord(persistedState.customerDraft)
          ? persistedState.customerDraft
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
          customerDraft: {
            skidNum:
              typeof customerDraft.skidNum === 'string'
                ? customerDraft.skidNum
                : '',
            name:
              typeof customerDraft.name === 'string'
                ? customerDraft.name
                : '',
            nameWasEdited: customerDraft.nameWasEdited === true,
            state:
              customerDraft.state === 'loading' ||
              customerDraft.state === 'loaded' ||
              customerDraft.state === 'on_hold'
                ? customerDraft.state
                : 'empty',
          },
        };
      },
      partialize: ({ activeTab, reportDraft, customerDraft }) => ({
        activeTab,
        reportDraft,
        customerDraft,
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
