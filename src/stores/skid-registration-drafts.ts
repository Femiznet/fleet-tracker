'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  skidExportFields,
  skidImportFields,
  type SkidExportField,
  type SkidImportField,
} from '@/lib/skids/skid-spreadsheet-fields';

export type SkidState = 'empty' | 'loading' | 'loaded' | 'on_hold';
export type SpreadsheetFormat = 'csv' | 'xlsx';

export type SkidRegistrationDraft = {
  skidNum: string;
  slugNum: string;
  currentLoc: string;
  state: SkidState;
  isNew: boolean;
};

export type SkidManagementDraft = {
  skidNum: string;
  slugNum: string;
  currentLoc: string;
  isNew: boolean;
};

type PersistedSkidRegistrationDrafts = {
  registrationDraft: SkidRegistrationDraft;
  isSlugNumCustomized: boolean;
  selectedImportFields: SkidImportField[];
  selectedExportFields: SkidExportField[];
  importFormat: SpreadsheetFormat;
  exportFormat: SpreadsheetFormat;
  isManagerOpen: boolean;
  managerSearchInput: string;
  managerSearchQuery: string;
  managerPage: number;
  editingSkidId: string | null;
  editingDraft: SkidManagementDraft | null;
};

type SkidRegistrationDraftStore = PersistedSkidRegistrationDrafts & {
  hasHydrated: boolean;
  hydrationError: string | null;
  setHasHydrated: (hasHydrated: boolean) => void;
  setHydrationError: (message: string | null) => void;
  updateRegistrationDraft: (updates: Partial<SkidRegistrationDraft>) => void;
  setSlugNumCustomized: (customized: boolean) => void;
  resetRegistrationDraft: (currentLoc: string) => void;
  setSelectedImportFields: (fields: SkidImportField[]) => void;
  setSelectedExportFields: (fields: SkidExportField[]) => void;
  setImportFormat: (format: SpreadsheetFormat) => void;
  setExportFormat: (format: SpreadsheetFormat) => void;
  setManagerOpen: (isOpen: boolean) => void;
  setManagerSearchInput: (search: string) => void;
  setManagerSearchQuery: (query: string) => void;
  setManagerPage: (page: number) => void;
  setManagerEditing: (id: string, draft: SkidManagementDraft) => void;
  updateManagerEditingDraft: (updates: Partial<SkidManagementDraft>) => void;
  clearManagerEditing: () => void;
};

const initialRegistrationDraft: SkidRegistrationDraft = {
  skidNum: '',
  slugNum: '',
  currentLoc: '',
  state: 'empty',
  isNew: false,
};

export const useSkidRegistrationDraftStore =
  create<SkidRegistrationDraftStore>()(
    persist<
      SkidRegistrationDraftStore,
      [],
      [],
      PersistedSkidRegistrationDrafts
    >(
      (set) => ({
        registrationDraft: initialRegistrationDraft,
        isSlugNumCustomized: false,
        selectedImportFields: skidImportFields.map((field) => field.key),
        selectedExportFields: skidExportFields.map((field) => field.key),
        importFormat: 'xlsx',
        exportFormat: 'xlsx',
        isManagerOpen: false,
        managerSearchInput: '',
        managerSearchQuery: '',
        managerPage: 1,
        editingSkidId: null,
        editingDraft: null,
        hasHydrated: false,
        hydrationError: null,
        setHasHydrated: (hasHydrated) => set({ hasHydrated }),
        setHydrationError: (hydrationError) => set({ hydrationError }),
        updateRegistrationDraft: (updates) =>
          set((state) => ({
            registrationDraft: { ...state.registrationDraft, ...updates },
          })),
        setSlugNumCustomized: (isSlugNumCustomized) =>
          set({ isSlugNumCustomized }),
        resetRegistrationDraft: (currentLoc) =>
          set({
            registrationDraft: {
              ...initialRegistrationDraft,
              currentLoc,
            },
            isSlugNumCustomized: false,
          }),
        setSelectedImportFields: (selectedImportFields) =>
          set({ selectedImportFields }),
        setSelectedExportFields: (selectedExportFields) =>
          set({ selectedExportFields }),
        setImportFormat: (importFormat) => set({ importFormat }),
        setExportFormat: (exportFormat) => set({ exportFormat }),
        setManagerOpen: (isManagerOpen) => set({ isManagerOpen }),
        setManagerSearchInput: (managerSearchInput) =>
          set({ managerSearchInput }),
        setManagerSearchQuery: (managerSearchQuery) =>
          set({ managerSearchQuery }),
        setManagerPage: (managerPage) => set({ managerPage }),
        setManagerEditing: (editingSkidId, editingDraft) =>
          set({ editingSkidId, editingDraft }),
        updateManagerEditingDraft: (updates) =>
          set((state) => ({
            editingDraft: state.editingDraft
              ? { ...state.editingDraft, ...updates }
              : null,
          })),
        clearManagerEditing: () =>
          set({ editingSkidId: null, editingDraft: null }),
      }),
      {
        name: 'fleet-tracker:skid-registration-drafts',
        storage: createJSONStorage(() => sessionStorage),
        skipHydration: true,
        partialize: ({
          registrationDraft,
          isSlugNumCustomized,
          selectedImportFields,
          selectedExportFields,
          importFormat,
          exportFormat,
          isManagerOpen,
          managerSearchInput,
          managerSearchQuery,
          managerPage,
          editingSkidId,
          editingDraft,
        }) => ({
          registrationDraft,
          isSlugNumCustomized,
          selectedImportFields,
          selectedExportFields,
          importFormat,
          exportFormat,
          isManagerOpen,
          managerSearchInput,
          managerSearchQuery,
          managerPage,
          editingSkidId,
          editingDraft,
        }),
        onRehydrateStorage: () => (state, error) => {
          state?.setHasHydrated(true);
          if (error) {
            state?.setHydrationError(
              'Saved skid form values could not be restored. Your previous entries may be lost.',
            );
          }
        },
      },
    ),
  );

export function useSkidRegistrationDraftHydration() {
  const hasHydrated = useSkidRegistrationDraftStore(
    (state) => state.hasHydrated,
  );

  useEffect(() => {
    if (useSkidRegistrationDraftStore.persist.hasHydrated()) {
      useSkidRegistrationDraftStore.getState().setHasHydrated(true);
      return;
    }

    void useSkidRegistrationDraftStore.persist.rehydrate().catch(() => {
      const store = useSkidRegistrationDraftStore.getState();
      store.setHydrationError(
        'Saved skid form values could not be restored. Your previous entries may be lost.',
      );
      store.setHasHydrated(true);
    });
  }, []);

  return hasHydrated;
}
