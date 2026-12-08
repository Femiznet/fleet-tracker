'use client';

import Link from 'next/link';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clipboard,
  LoaderCircle,
  Plus,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  getPlantStatusAction,
  updatePlantSkidAction,
  updatePlantStatusAction,
} from '@/actions/plant-status';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  createCustomerSkidLoadingAction,
  deleteCustomerSkidLoadingAction,
  dispatchCustomerSkidLoadingAction,
  getLastCustomerNameForSkidAction,
  updateCustomerSkidLoadingAction,
} from '@/actions/customer-skid-loadings';
import { updatePlantStatusTruckAction } from '@/actions/trucks';
import { listDispatchSkidsAction } from '@/actions/skids';
import type { PlantStatusMetrics } from '@fleet/database/schema';
import { formatPlantStatusMessage } from '../../../packages/features/plant-status/lib/format-message';
import type { PlantStatusSkidOption } from '@/actions/skids';
import type { PlantStatusTruckOption } from '@/actions/trucks';
import {
  announceFleetDataChanged,
  subscribeToFleetDataChanges,
} from '@/lib/events/fleet-data-events';
import {
  createPlantStatusDraftId,
  usePlantStatusDraftHydration,
  usePlantStatusDraftStore,
  type CompressorEntry,
  type ExtraEntry,
  type ExtraField,
  type MetricValues,
} from '@/stores/plant-status-drafts';
import { useToastStore } from '@/stores/toasts';

type AssetKind = 'skids' | 'trucks';
type SkidOwner = 'all' | 'company' | 'customer';
type CustomerSkidState = 'empty' | 'loading' | 'loaded' | 'on_hold';
type SkidAssetState =
  | 'all'
  | 'loading'
  | 'on_hold'
  | 'loaded'
  | 'empty'
  | 'washing'
  | 'maintenance';
type TruckAssetState =
  'all' | 'available' | 'standby' | 'maintenance' | 'in_transit' | 'returning';
const PLANT_ASSET_SKID_PAGE_SIZE = 5;
type SnapshotAssetTarget =
  | { kind: 'skids'; owner: SkidOwner; state: SkidAssetState }
  | { kind: 'trucks'; state: TruckAssetState };

type DashboardData = Extract<
  Awaited<ReturnType<typeof getPlantStatusAction>>,
  { success: true }
>['data'];
type DispatchSkid = { id: string; skidNum: string };
type SkidDraft = {
  state: PlantStatusSkidOption['state'];
  isForWashing: boolean;
  isInMaintenance: boolean;
  maintenanceNote: string;
  plantStatusPriority: 'washing' | 'maintenance';
};
const FLEET_DATA_REFRESH_INTERVAL_MS = 30_000;

function compressorEntries(values?: Record<string, string>): CompressorEntry[] {
  return Array.from({ length: 10 }, (_, index) => {
    const number = index + 1;
    const stored =
      values?.[`COMPRESSOR ${number}`] ?? values?.[`COMP ${number}`] ?? '';
    const match = stored.match(/^(ON|OFF)(?:\s*[-:–—]?\s*(.*))?$/i);

    return {
      number,
      on: match?.[1]?.toUpperCase() === 'ON',
      note: match?.[2]?.trim() ?? '',
    };
  });
}

function metricValue(value: number | undefined) {
  return value === undefined ? '' : String(value);
}

function createExtraField(): ExtraField {
  return { id: createPlantStatusDraftId(), name: '', value: '' };
}

function createExtraEntry(header = ''): ExtraEntry {
  return {
    id: createPlantStatusDraftId(),
    header,
    fields: [createExtraField()],
  };
}

function reportExtraEntries(
  metrics: PlantStatusMetrics | null | undefined,
): ExtraEntry[] {
  const storedFields = metrics?.extraFields;
  const fields: {
    header?: string;
    name: string;
    value: string | number;
  }[] = Array.isArray(storedFields)
    ? storedFields
    : Object.entries(storedFields ?? {})
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([name, value]) => ({ name, value }));
  const groups = new Map<string, ExtraEntry>();

  fields.forEach(({ header, name, value }) => {
    const sectionHeader = header ?? '';
    const key = sectionHeader.trim().toLocaleUpperCase();
    let group = groups.get(key);
    if (!group) {
      group = {
        id: createPlantStatusDraftId(),
        header: sectionHeader,
        fields: [],
      };
      groups.set(key, group);
    }
    group.fields.push({
      id: createPlantStatusDraftId(),
      name,
      value: String(value),
    });
  });

  return [...groups.values()];
}

function numberValue(value: string) {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function stateLabel(state: string) {
  if (state === 'on_hold') return 'On hold';
  return state.charAt(0).toUpperCase() + state.slice(1);
}

function isCustomerSkidState(value: string): value is CustomerSkidState {
  return (
    value === 'empty' ||
    value === 'loading' ||
    value === 'loaded' ||
    value === 'on_hold'
  );
}

function FilterChoiceGroup<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition ${
            value === option.value
              ? 'border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-foreground)]'
              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--brand)]/50'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function statusPillClass(status: string) {
  if (status === 'maintenance') {
    return 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300';
  }
  if (status === 'loaded' || status === 'available') {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300';
  }
  if (status === 'loading' || status === 'on_hold' || status === 'standby') {
    return 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300';
  }
  return 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]';
}

function formatTime(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function getSkidSection(skid: DashboardData['plantSkids'][number]) {
  if (
    skid.status === 'maintenance' &&
    skid.isForWashing &&
    skid.plantStatusPriority === 'washing'
  ) {
    return 'Washing';
  }
  if (skid.status === 'maintenance') return 'Maintenance';
  if (skid.isForWashing) return 'Washing';
  if (skid.state === 'on_hold') return 'On hold';
  if (skid.isNew && skid.state === 'loaded') return 'New loaded';
  return stateLabel(skid.state);
}

function plantSkidMatchesStatus(
  skid: DashboardData['plantSkids'][number],
  stateFilter: SkidAssetState,
) {
  const section = getSkidSection(skid);
  if (stateFilter === 'all') return true;
  if (stateFilter === 'washing' || stateFilter === 'maintenance') {
    return section.toLowerCase() === stateFilter;
  }
  if (section === 'Washing' || section === 'Maintenance') return false;
  return skid.state === stateFilter;
}

function readInputClass() {
  return 'min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--ring)]';
}

function MetricInput({
  label,
  value,
  onChange,
  suffix,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
        {label}
      </span>
      <span className="flex items-center gap-2">
        <input
          className={readInputClass()}
          type="number"
          step="any"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {suffix ? (
          <span className="shrink-0 text-xs text-[var(--muted)]">{suffix}</span>
        ) : null}
      </span>
    </label>
  );
}

function AssetCategoryPagination({
  label,
  itemLabel = 'assets',
  page,
  pageCount,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: {
  label: string;
  itemLabel?: string;
  page: number;
  pageCount: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}) {
  const firstPageNumber = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pageNumbers = Array.from(
    { length: Math.min(pageCount, 5) },
    (_, index) => firstPageNumber + index,
  );

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <label className="flex items-center gap-2 text-xs font-medium text-[var(--muted)]">
        Show
        <select
          className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number(event.target.value))}
          aria-label={`${label} per page`}
        >
          {[5, 6, 12, 100].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        per page
      </label>
      <nav
        aria-label={`${label} pages`}
        className="flex flex-wrap items-center justify-end gap-1"
      >
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
          className="min-h-9 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
        >
          Previous
        </button>
        {pageNumbers.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => onPageChange(pageNumber)}
            aria-current={page === pageNumber ? 'page' : undefined}
            className={`grid size-9 place-items-center rounded-lg border text-xs font-semibold ${
              page === pageNumber
                ? 'border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-foreground)]'
                : 'border-[var(--border)] hover:bg-[var(--bg)]'
            }`}
          >
            {pageNumber}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page === pageCount}
          className="min-h-9 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
        </button>
      </nav>
      <span className="w-full text-right text-xs text-[var(--muted)] sm:w-auto">
        Page {page} of {pageCount} · {totalItems}{' '}
        {totalItems === 1 ? itemLabel.replace(/s$/, '') : itemLabel}
      </span>
    </div>
  );
}

export default function PlantStatusClient({
  initialData,
  initialDispatchSkids,
  initialDispatchError,
}: {
  initialData: DashboardData;
  initialDispatchSkids: DispatchSkid[];
  initialDispatchError: string | null;
}) {
  const hasDraftHydrated = usePlantStatusDraftHydration();
  const [data, setData] = useState(initialData);
  const [dispatchSkids, setDispatchSkids] = useState(initialDispatchSkids);
  const [dispatchError, setDispatchError] = useState(initialDispatchError);
  const activeTab = usePlantStatusDraftStore((state) => state.activeTab);
  const setActiveTab = usePlantStatusDraftStore((state) => state.setActiveTab);
  const reportDraft = usePlantStatusDraftStore((state) => state.reportDraft);
  const updateReportDraft = usePlantStatusDraftStore(
    (state) => state.updateReportDraft,
  );
  const setMetrics = usePlantStatusDraftStore((state) => state.setMetrics);
  const setCompressors = usePlantStatusDraftStore(
    (state) => state.setCompressors,
  );
  const setExtraEntries = usePlantStatusDraftStore(
    (state) => state.setExtraEntries,
  );
  const customerDraft = usePlantStatusDraftStore(
    (state) => state.customerDraft,
  );
  const setCustomerDraft = usePlantStatusDraftStore(
    (state) => state.setCustomerDraft,
  );
  const setExtraFieldPage = usePlantStatusDraftStore(
    (state) => state.setExtraFieldPage,
  );
  const setExtraFieldPageSize = usePlantStatusDraftStore(
    (state) => state.setExtraFieldPageSize,
  );
  const hasHydrationError = usePlantStatusDraftStore(
    (state) => state.hydrationError,
  );
  const {
    officers,
    metrics,
    compressors,
    extraEntries,
    reportNotes,
    reportDirty,
    extraFieldPage,
    extraFieldPageSize,
  } = reportDraft;
  const customerSkidNum = customerDraft.skidNum;
  const customerName = customerDraft.name;
  const [assetKind, setAssetKind] = useState<AssetKind>('skids');
  const [skidOwner, setSkidOwner] = useState<SkidOwner>('all');
  const [skidAssetState, setSkidAssetState] = useState<SkidAssetState>('all');
  const [truckAssetState, setTruckAssetState] =
    useState<TruckAssetState>('all');
  const [skidPage, setSkidPage] = useState(1);
  const [visibleTruckCount, setVisibleTruckCount] = useState(12);
  const [refreshing, setRefreshing] = useState(false);
  const [savingReport, setSavingReport] = useState(false);

  const [selectedSkid, setSelectedSkid] =
    useState<PlantStatusSkidOption | null>(null);
  const [selectedTruck, setSelectedTruck] =
    useState<PlantStatusTruckOption | null>(null);
  const [skidDraft, setSkidDraft] = useState<SkidDraft | null>(null);
  const [truckEditorStatus, setTruckEditorStatus] = useState<
    'available' | 'standby' | 'maintenance'
  >('available');
  const [truckMaintenanceNote, setTruckMaintenanceNote] = useState('');
  const [savingAsset, setSavingAsset] = useState(false);

  const [lastCustomerName, setLastCustomerName] = useState<string | null>(null);
  const [addingCustomerSkid, setAddingCustomerSkid] = useState(false);
  const [customerActionIds, setCustomerActionIds] = useState<Set<string>>(
    () => new Set(),
  );

  const customerNumberRef = useRef<HTMLInputElement>(null);
  const assetPanelRef = useRef<HTMLElement>(null);
  const shouldScrollToAssetsRef = useRef(false);
  const assetEditorDialogRef = useRef<HTMLDialogElement>(null);
  const assetSelectionVersion = useRef(0);
  const pendingAssetScrollId = useRef<string | null>(null);
  const dashboardRequestVersion = useRef(0);
  const customerActionIdsRef = useRef(new Set<string>());
  const compressorDetailsRef = useRef<HTMLDetailsElement>(null);
  const extraFieldsDetailsRef = useRef<HTMLDetailsElement>(null);
  const previewDetailsRef = useRef<HTMLDetailsElement>(null);

  const setErrorMessage = useCallback((message: string | null) => {
    if (message) useToastStore.getState().showToast('error', message);
  }, []);
  const setMessage = useCallback((message: string | null) => {
    if (message) useToastStore.getState().showToast('success', message);
  }, []);

  function setOfficers(value: string) {
    updateReportDraft({ officers: value });
  }

  function setReportNotes(value: string) {
    updateReportDraft({ reportNotes: value });
  }

  function setReportDirty(value: boolean) {
    updateReportDraft({ reportDirty: value });
  }

  function closePlantStatusCards() {
    for (const details of [
      compressorDetailsRef.current,
      extraFieldsDetailsRef.current,
      previewDetailsRef.current,
    ]) {
      if (details) details.open = false;
    }
  }

  function setCustomerName(value: string) {
    setCustomerDraft({ name: value, nameWasEdited: true });
  }

  useEffect(() => {
    if (!hasDraftHydrated || reportDraft.initialized) return;
    usePlantStatusDraftStore.getState().initializeReportDraft({
      officers: initialData.previousOfficers,
      metrics: {
        inletPressureBar: metricValue(
          initialData.previousMetrics?.inletPressureBar,
        ),
        loadingPressureBar: metricValue(
          initialData.previousMetrics?.loadingPressureBar,
        ),
      },
      compressors: compressorEntries(initialData.previousMetrics?.compressors),
      extraEntries: reportExtraEntries(initialData.previousMetrics),
      reportNotes: initialData.plantStatus?.notes ?? '',
    });
  }, [hasDraftHydrated, initialData, reportDraft.initialized]);

  useEffect(() => {
    if (hasHydrationError) {
      useToastStore.getState().showToast('error', hasHydrationError);
    }
  }, [hasHydrationError]);

  useEffect(() => {
    if (activeTab !== 'assets' || !shouldScrollToAssetsRef.current) return;
    assetPanelRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
    shouldScrollToAssetsRef.current = false;
  }, [activeTab]);

  useEffect(() => {
    const dialog = assetEditorDialogRef.current;
    if (!dialog) return;

    if (selectedSkid || selectedTruck) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedSkid, selectedTruck]);

  const plantSkids = useMemo(() => {
    return [...data.plantSkids].sort((first, second) =>
      first.skidNum.localeCompare(second.skidNum, undefined, {
        numeric: true,
      }),
    );
  }, [data.plantSkids]);

  const refreshDashboard = useCallback(
    async (preserveReportDraft = false) => {
      const requestVersion = ++dashboardRequestVersion.current;
      setRefreshing(true);
      try {
        const [dashboardResult, dispatchResult] = await Promise.all([
          getPlantStatusAction(),
          listDispatchSkidsAction(),
        ]);

        if (dashboardRequestVersion.current !== requestVersion) return false;
        if (!dashboardResult.success) {
          setErrorMessage(dashboardResult.error.error);
          return false;
        }

        setData(dashboardResult.data);
        const currentReportDraft =
          usePlantStatusDraftStore.getState().reportDraft;
        if (!preserveReportDraft && !currentReportDraft.reportDirty) {
          usePlantStatusDraftStore.getState().updateReportDraft({
            officers: dashboardResult.data.previousOfficers,
            metrics: {
              inletPressureBar: metricValue(
                dashboardResult.data.previousMetrics?.inletPressureBar,
              ),
              loadingPressureBar: metricValue(
                dashboardResult.data.previousMetrics?.loadingPressureBar,
              ),
            },
            compressors: compressorEntries(
              dashboardResult.data.previousMetrics?.compressors,
            ),
            extraEntries: reportExtraEntries(
              dashboardResult.data.previousMetrics,
            ),
            reportNotes: dashboardResult.data.plantStatus?.notes ?? '',
            reportDirty: false,
            initialized: true,
          });
        }

        if (dispatchResult.success) {
          setDispatchSkids(dispatchResult.data);
          setDispatchError(null);
        } else {
          setDispatchError(dispatchResult.error.error);
        }

        setErrorMessage(null);
        return true;
      } catch (error) {
        if (dashboardRequestVersion.current !== requestVersion) return false;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Could not refresh plant status.',
        );
        return false;
      } finally {
        if (dashboardRequestVersion.current === requestVersion) {
          setRefreshing(false);
        }
      }
    },
    [setErrorMessage],
  );

  const lastAutoRefreshAt = useRef(0);
  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastAutoRefreshAt.current < 1200) return;
      lastAutoRefreshAt.current = now;
      void refreshDashboard();
    }
    function refreshAfterFleetDataChange() {
      if (
        savingAsset ||
        addingCustomerSkid ||
        customerActionIdsRef.current.size > 0
      ) {
        return;
      }
      refreshWhenVisible();
    }
    const refreshInterval = window.setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !savingAsset &&
        !addingCustomerSkid &&
        customerActionIdsRef.current.size === 0
      ) {
        refreshWhenVisible();
      }
    }, FLEET_DATA_REFRESH_INTERVAL_MS);

    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    const unsubscribeFromDataChanges = subscribeToFleetDataChanges(
      refreshAfterFleetDataChange,
    );

    return () => {
      window.clearInterval(refreshInterval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      unsubscribeFromDataChanges();
    };
  }, [addingCustomerSkid, refreshDashboard, savingAsset]);

  useEffect(() => {
    const initialRefreshId = window.setTimeout(() => {
      void refreshDashboard(true);
    }, 0);

    return () => window.clearTimeout(initialRefreshId);
  }, [refreshDashboard]);

  useEffect(() => {
    const number = customerSkidNum.trim();
    if (!number || !/^\d+$/.test(number)) return;

    let active = true;
    const timeoutId = window.setTimeout(async () => {
      try {
        const result = await getLastCustomerNameForSkidAction(number);
        if (!active) return;
        if (!result.success) {
          setErrorMessage(result.error.error);
          return;
        }
        setLastCustomerName(result.data);
        if (result.data && !customerDraft.nameWasEdited) {
          setCustomerDraft({ name: result.data });
        }
      } catch (error) {
        if (!active) return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Could not look up the previous customer name.',
        );
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [
    customerDraft.nameWasEdited,
    customerSkidNum,
    setCustomerDraft,
    setErrorMessage,
  ]);

  const filteredSkidRows = useMemo(() => {
    const companyRows =
      skidOwner === 'customer'
        ? []
        : plantSkids.filter(
            (skid) =>
              skid.customerId === null &&
              plantSkidMatchesStatus(skid, skidAssetState),
          );
    const registeredCustomerRows =
      skidOwner === 'company'
        ? []
        : plantSkids.filter(
            (skid) =>
              skid.customerId !== null &&
              plantSkidMatchesStatus(skid, skidAssetState),
          );
    const customerLoadingRows =
      skidOwner === 'company' ||
      skidAssetState === 'washing' ||
      skidAssetState === 'maintenance'
        ? []
        : data.customerSkidLoadings.filter(
            (loading) =>
              skidAssetState === 'all' || loading.state === skidAssetState,
          );

    return [
      ...companyRows.map((item) => ({ category: 'company' as const, item })),
      ...registeredCustomerRows.map((item) => ({
        category: 'registered-customer' as const,
        item,
      })),
      ...customerLoadingRows.map((item) => ({
        category: 'customer-loading' as const,
        item,
      })),
    ];
  }, [plantSkids, data.customerSkidLoadings, skidAssetState, skidOwner]);
  const skidPageCount = Math.max(
    1,
    Math.ceil(filteredSkidRows.length / PLANT_ASSET_SKID_PAGE_SIZE),
  );
  const currentSkidPage = Math.min(skidPage, skidPageCount);
  const visibleSkidRows = filteredSkidRows.slice(
    (currentSkidPage - 1) * PLANT_ASSET_SKID_PAGE_SIZE,
    currentSkidPage * PLANT_ASSET_SKID_PAGE_SIZE,
  );
  const plantSkidSearchOptions = [
    ...plantSkids.map((skid) => {
      const ownerLabel = skid.customerId
        ? `Customer${skid.customerName ? ` · ${skid.customerName}` : ''}`
        : 'Company';
      const customerSkidLabel =
        skid.customerId && skid.customerName
          ? `${skid.customerName}(${skid.skidNum}) — `
          : '';
      return {
        value: `registered:${skid.id}`,
        label: `${customerSkidLabel}Skid ${skid.skidNum} — ${ownerLabel} — ${stateLabel(skid.state)}`,
      };
    }),
    ...data.customerSkidLoadings.map((loading) => ({
      value: `customer-loading:${loading.id}`,
      label: `${loading.customerName}(${loading.skidNum}) — Customer skid — ${stateLabel(loading.state)}`,
    })),
  ];

  useEffect(() => {
    const targetId = pendingAssetScrollId.current;
    if (
      !targetId ||
      !visibleSkidRows.some(
        (row) =>
          row.category === 'customer-loading' && row.item.id === targetId,
      )
    ) {
      return;
    }

    document
      .getElementById(`plant-status-asset-customer-${targetId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    pendingAssetScrollId.current = null;
  }, [visibleSkidRows]);

  const filteredTruckRows = useMemo(() => {
    const plantTrucks =
      truckAssetState === 'in_transit' || truckAssetState === 'returning'
        ? []
        : data.plantTrucks.filter(
            (truck) =>
              truckAssetState === 'all' || truck.status === truckAssetState,
          );
    const inTransit =
      truckAssetState === 'all' || truckAssetState === 'in_transit'
        ? data.fleetSnapshot.trucksInTransit
        : [];
    const returning =
      truckAssetState === 'all' || truckAssetState === 'returning'
        ? data.fleetSnapshot.returningTrucks
        : [];

    return [
      ...plantTrucks.map((item) => ({
        kind: 'truck' as const,
        id: item.id,
        item,
      })),
      ...inTransit.map((item) => ({
        kind: 'in_transit' as const,
        id: item.movementId,
        item,
      })),
      ...returning.map((item) => ({
        kind: 'returning' as const,
        id: item.movementId,
        item,
      })),
    ];
  }, [
    data.fleetSnapshot.returningTrucks,
    data.fleetSnapshot.trucksInTransit,
    data.plantTrucks,
    truckAssetState,
  ]);
  const visibleTruckRows = filteredTruckRows.slice(0, visibleTruckCount);

  function markReportDirty() {
    setReportDirty(true);
  }

  function updateMetric(key: keyof MetricValues, value: string) {
    setMetrics((current) => ({ ...current, [key]: value }));
    markReportDirty();
  }

  const buildMetrics = useCallback((): PlantStatusMetrics => {
    const compressorRecord: Record<string, string> = {};
    for (const entry of compressors) {
      const state = entry.on ? 'ON' : 'OFF';
      const note = entry.note.trim().replace(/^\((.*)\)$/, '$1');
      compressorRecord[`COMPRESSOR ${entry.number}`] = note
        ? `${state} (${note})`
        : state;
    }

    const additionalValues: {
      header?: string;
      name: string;
      value: string | number;
    }[] = [];
    for (const section of extraEntries) {
      const header = section.header.trim();
      for (const entry of section.fields) {
        const name = entry.name.trim();
        if (!name || !entry.value.trim()) continue;
        const numericValue = Number(entry.value);
        additionalValues.push({
          ...(header ? { header } : {}),
          name,
          value: Number.isFinite(numericValue)
            ? numericValue
            : entry.value.trim(),
        });
      }
    }

    return {
      inletPressureBar: numberValue(metrics.inletPressureBar),
      loadingPressureBar: numberValue(metrics.loadingPressureBar),
      compressors: compressorRecord,
      extraFields: additionalValues,
    };
  }, [compressors, extraEntries, metrics]);

  const reportPreviewMessage = useMemo(
    () =>
      reportDirty
        ? formatPlantStatusMessage(
            officers,
            buildMetrics(),
            data.fleetSnapshot,
            reportNotes,
          )
        : data.formattedMessage,
    [
      buildMetrics,
      data.fleetSnapshot,
      data.formattedMessage,
      officers,
      reportDirty,
      reportNotes,
    ],
  );

  async function saveReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportDirty) return;
    if (!canAddExtraField) {
      setErrorMessage(
        'Complete every additional report field or remove it before saving.',
      );
      return;
    }
    if (!officers.trim()) {
      setErrorMessage('Enter the logistics officer on duty before saving.');
      return;
    }

    const numericEntries = Object.entries(metrics).filter(([, value]) =>
      value.trim(),
    );
    if (numericEntries.some(([, value]) => !Number.isFinite(Number(value)))) {
      setErrorMessage('Enter valid numbers in the plant metrics.');
      return;
    }

    const submittedDraftFingerprint = JSON.stringify({
      officers,
      metrics,
      compressors,
      extraEntries,
      reportNotes,
    });
    setSavingReport(true);
    setErrorMessage(null);
    try {
      const result = await updatePlantStatusAction({
        officersOnDuty: officers,
        metrics: buildMetrics(),
        notes: reportNotes,
      });

      if (!result.success) {
        setErrorMessage(result.error.error);
        return;
      }

      setData((current) => ({
        ...current,
        plantStatus: result.data.plantStatus,
        previousMetrics: result.data.plantStatus.metrics,
        previousOfficers: result.data.plantStatus.officersOnDuty,
        fleetSnapshot: result.data.fleetSnapshot,
        dailyDispatchSummary: result.data.dailyDispatchSummary,
        formattedMessage: result.data.formattedMessage,
      }));
      const currentReportDraft =
        usePlantStatusDraftStore.getState().reportDraft;
      const currentDraftFingerprint = JSON.stringify({
        officers: currentReportDraft.officers,
        metrics: currentReportDraft.metrics,
        compressors: currentReportDraft.compressors,
        extraEntries: currentReportDraft.extraEntries,
        reportNotes: currentReportDraft.reportNotes,
      });
      if (currentDraftFingerprint === submittedDraftFingerprint) {
        updateReportDraft({
          officers: result.data.plantStatus.officersOnDuty,
          reportNotes: result.data.plantStatus.notes ?? '',
          reportDirty: false,
        });
      }
      closePlantStatusCards();
      setMessage('Plant report saved and preview refreshed.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not save the report.',
      );
    } finally {
      setSavingReport(false);
    }
  }

  async function copyReport() {
    if (reportDirty) {
      setErrorMessage('Save the report before copying the latest preview.');
      return;
    }
    try {
      if (!navigator.clipboard) {
        throw new Error('Clipboard access is unavailable in this browser.');
      }
      await navigator.clipboard.writeText(data.formattedMessage);
      setMessage('WhatsApp report copied to the clipboard.');
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not copy the WhatsApp report.',
      );
    }
  }

  function selectSkid(skid: PlantStatusSkidOption) {
    assetSelectionVersion.current += 1;
    setSelectedTruck(null);
    setSelectedSkid(skid);
    setSkidDraft({
      state: skid.state,
      isForWashing: skid.isForWashing,
      isInMaintenance: skid.status === 'maintenance',
      maintenanceNote: skid.maintenanceNote ?? '',
      plantStatusPriority:
        skid.plantStatusPriority ??
        (skid.status === 'maintenance' ? 'maintenance' : 'washing'),
    });
  }

  function selectTruck(truck: PlantStatusTruckOption) {
    assetSelectionVersion.current += 1;
    setSelectedSkid(null);
    setSkidDraft(null);
    setSelectedTruck(truck);
    setTruckEditorStatus(
      truck.status === 'standby' || truck.status === 'maintenance'
        ? truck.status
        : 'available',
    );
    setTruckMaintenanceNote(truck.maintenanceNote ?? '');
  }

  function skidHasChanges() {
    if (!selectedSkid || !skidDraft) return false;
    const originalPriority =
      selectedSkid.plantStatusPriority ??
      (selectedSkid.status === 'maintenance' ? 'maintenance' : 'washing');
    return (
      skidDraft.state !== selectedSkid.state ||
      skidDraft.isForWashing !== selectedSkid.isForWashing ||
      skidDraft.isInMaintenance !== (selectedSkid.status === 'maintenance') ||
      (skidDraft.isInMaintenance &&
        skidDraft.maintenanceNote.trim() !==
          (selectedSkid.maintenanceNote ?? '').trim()) ||
      (skidDraft.isForWashing &&
        skidDraft.isInMaintenance &&
        skidDraft.plantStatusPriority !== originalPriority)
    );
  }

  function truckHasChanges() {
    if (!selectedTruck) return false;
    const originalStatus =
      selectedTruck.status === 'standby' ||
      selectedTruck.status === 'maintenance'
        ? selectedTruck.status
        : 'available';
    return (
      truckEditorStatus !== originalStatus ||
      (truckEditorStatus === 'maintenance' &&
        truckMaintenanceNote.trim() !==
          (selectedTruck.maintenanceNote ?? '').trim())
    );
  }

  function clearSelection() {
    assetSelectionVersion.current += 1;
    setSelectedSkid(null);
    setSelectedTruck(null);
    setSkidDraft(null);
  }

  async function saveSkidUpdate() {
    if (!selectedSkid || !skidDraft || !skidHasChanges()) return;
    if (
      skidDraft.isForWashing &&
      (skidDraft.state === 'loading' || skidDraft.state === 'on_hold')
    ) {
      setErrorMessage(
        'Turn off Washing before changing this skid to Loading or On hold.',
      );
      return;
    }
    if (skidDraft.isInMaintenance && !skidDraft.maintenanceNote.trim()) {
      setErrorMessage('A maintenance note is required for this skid.');
      return;
    }

    const selectionVersionAtStart = assetSelectionVersion.current;
    setSavingAsset(true);
    setErrorMessage(null);
    try {
      const result = await updatePlantSkidAction({
        id: selectedSkid.id,
        state: skidDraft.state,
        isForWashing: skidDraft.isForWashing,
        isInMaintenance: skidDraft.isInMaintenance,
        ...(skidDraft.isInMaintenance
          ? { maintenanceNote: skidDraft.maintenanceNote }
          : {}),
        ...(skidDraft.isForWashing && skidDraft.isInMaintenance
          ? { plantStatusPriority: skidDraft.plantStatusPriority }
          : {}),
      });

      if (!result.success) {
        setErrorMessage(result.error.error);
        return;
      }

      announceFleetDataChanged();
      if (assetSelectionVersion.current === selectionVersionAtStart) {
        clearSelection();
      }
      setMessage(`Skid ${selectedSkid.skidNum} updated.`);
      await refreshDashboard(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not update this skid.',
      );
    } finally {
      setSavingAsset(false);
    }
  }

  async function saveTruckUpdate() {
    if (!selectedTruck || !truckHasChanges()) return;
    if (truckEditorStatus === 'maintenance' && !truckMaintenanceNote.trim()) {
      setErrorMessage('A maintenance note is required for this truck.');
      return;
    }

    const selectionVersionAtStart = assetSelectionVersion.current;
    setSavingAsset(true);
    setErrorMessage(null);
    try {
      const result = await updatePlantStatusTruckAction(selectedTruck.id, {
        status: truckEditorStatus,
        ...(truckEditorStatus === 'maintenance'
          ? { maintenanceNote: truckMaintenanceNote }
          : {}),
      });

      if (!result.success) {
        setErrorMessage(result.error.error);
        return;
      }

      announceFleetDataChanged();
      if (assetSelectionVersion.current === selectionVersionAtStart) {
        clearSelection();
      }
      setMessage(`Truck ${selectedTruck.truckNum} updated.`);
      await refreshDashboard(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not update this truck.',
      );
    } finally {
      setSavingAsset(false);
    }
  }

  async function addCustomerSkid(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddingCustomerSkid(true);
    setErrorMessage(null);
    try {
      const result = await createCustomerSkidLoadingAction({
        skidNum: customerSkidNum,
        customerName,
        state: customerDraft.state,
      });

      if (!result.success) {
        setErrorMessage(result.error.error);
        return;
      }

      announceFleetDataChanged();
      if (usePlantStatusDraftStore.getState().customerDraft === customerDraft) {
        setCustomerDraft({
          skidNum: '',
          name: '',
          nameWasEdited: false,
          state: 'empty',
        });
      }
      setLastCustomerName(null);
      setMessage(
        `Customer skid ${result.data.skidNum} added to today's status.`,
      );
      customerNumberRef.current?.focus();
      await refreshDashboard(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not add the customer skid.',
      );
    } finally {
      setAddingCustomerSkid(false);
    }
  }

  async function updateCustomerState(id: string, state: CustomerSkidState) {
    if (!beginCustomerAction(id)) return;
    setErrorMessage(null);
    try {
      const result = await updateCustomerSkidLoadingAction(id, { state });
      if (!result.success) {
        setErrorMessage(result.error.error);
        return;
      }
      announceFleetDataChanged();
      setMessage('Customer skid status updated.');
      await refreshDashboard(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not update the customer skid status.',
      );
    } finally {
      endCustomerAction(id);
    }
  }

  async function removeCustomerSkid(
    id: string,
    skidNum: string,
    state: string,
  ) {
    if (state === 'loaded') {
      setErrorMessage('Loaded customer skids must be dispatched, not deleted.');
      return;
    }
    if (!window.confirm(`Remove customer skid ${skidNum} from this report?`)) {
      return;
    }
    if (!beginCustomerAction(id)) return;
    setErrorMessage(null);
    try {
      const result = await deleteCustomerSkidLoadingAction(id);
      if (!result.success) {
        setErrorMessage(result.error.error);
        return;
      }
      announceFleetDataChanged();
      setMessage(`Customer skid ${skidNum} removed from the live status.`);
      await refreshDashboard(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not remove the customer skid.',
      );
    } finally {
      endCustomerAction(id);
    }
  }

  async function dispatchCustomerSkid(id: string, skidNum: string) {
    if (
      !window.confirm(
        `Dispatch customer skid ${skidNum}? This records its loading history and removes it from the live report.`,
      )
    ) {
      return;
    }
    if (!beginCustomerAction(id)) return;
    setErrorMessage(null);
    try {
      const result = await dispatchCustomerSkidLoadingAction(id);
      if (!result.success) {
        setErrorMessage(result.error.error);
        return;
      }
      announceFleetDataChanged();
      setMessage(
        `Customer skid ${skidNum} dispatched and recorded in history.`,
      );
      await refreshDashboard(true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not dispatch the customer skid.',
      );
    } finally {
      endCustomerAction(id);
    }
  }

  function beginCustomerAction(id: string) {
    if (customerActionIdsRef.current.has(id)) return false;

    const next = new Set(customerActionIdsRef.current);
    next.add(id);
    customerActionIdsRef.current = next;
    setCustomerActionIds(next);
    return true;
  }

  function endCustomerAction(id: string) {
    const next = new Set(customerActionIdsRef.current);
    next.delete(id);
    customerActionIdsRef.current = next;
    setCustomerActionIds(next);
  }

  function updateSkidDraft<K extends keyof SkidDraft>(
    key: K,
    value: SkidDraft[K],
  ) {
    setSkidDraft((current) => {
      if (!current) return current;
      const next = { ...current, [key]: value };
      if (key === 'isForWashing' && value === true) {
        next.plantStatusPriority = 'washing';
      }
      if (key === 'isInMaintenance' && value === true) {
        next.plantStatusPriority = 'maintenance';
      }
      if (key === 'isForWashing' && value === false && next.isInMaintenance) {
        next.plantStatusPriority = 'maintenance';
      }
      if (key === 'isInMaintenance' && value === false && next.isForWashing) {
        next.plantStatusPriority = 'washing';
      }
      return next;
    });
  }

  function updateExtraField(
    sectionIndex: number,
    fieldIndex: number,
    updates: Partial<ExtraField>,
  ) {
    setExtraEntries((current) =>
      current.map((section, index) =>
        index === sectionIndex
          ? {
              ...section,
              fields: section.fields.map((field, itemIndex) =>
                itemIndex === fieldIndex ? { ...field, ...updates } : field,
              ),
            }
          : section,
      ),
    );
    markReportDirty();
  }

  function moveExtraSection(sectionIndex: number, direction: -1 | 1) {
    setExtraEntries((current) => {
      const next = [...current];
      const destinationIndex = sectionIndex + direction;
      if (destinationIndex < 0 || destinationIndex >= next.length)
        return current;
      [next[sectionIndex], next[destinationIndex]] = [
        next[destinationIndex],
        next[sectionIndex],
      ];
      return next;
    });
    markReportDirty();
  }

  function moveExtraField(
    sectionIndex: number,
    fieldIndex: number,
    direction: -1 | 1,
  ) {
    setExtraEntries((current) => {
      const next = current.map((section) => ({
        ...section,
        fields: [...section.fields],
      }));
      const source = next[sectionIndex];
      const destinationFieldIndex = fieldIndex + direction;

      if (
        destinationFieldIndex >= 0 &&
        destinationFieldIndex < source.fields.length
      ) {
        [source.fields[fieldIndex], source.fields[destinationFieldIndex]] = [
          source.fields[destinationFieldIndex],
          source.fields[fieldIndex],
        ];
        return next;
      }

      const destinationSectionIndex = sectionIndex + direction;
      const destination = next[destinationSectionIndex];
      if (!destination) return current;

      const [field] = source.fields.splice(fieldIndex, 1);
      if (direction < 0) {
        destination.fields.push(field);
      } else {
        destination.fields.unshift(field);
      }
      if (source.fields.length === 0) {
        next.splice(sectionIndex, 1);
      }
      return next;
    });
    markReportDirty();
  }

  function removeExtraField(sectionIndex: number, fieldIndex: number) {
    setExtraEntries((current) =>
      current.flatMap((section, index) => {
        if (index !== sectionIndex) return [section];
        const fields = section.fields.filter(
          (_, itemIndex) => itemIndex !== fieldIndex,
        );
        return fields.length ? [{ ...section, fields }] : [];
      }),
    );
    markReportDirty();
  }

  function removeExtraSection(sectionIndex: number) {
    setExtraEntries((current) =>
      current.filter((_, index) => index !== sectionIndex),
    );
    markReportDirty();
  }

  const totalAssets =
    plantSkids.length +
    data.customerSkidLoadings.length +
    data.plantTrucks.length +
    data.fleetSnapshot.trucksInTransit.length +
    data.fleetSnapshot.returningTrucks.length;
  const extraFieldCount = extraEntries.reduce(
    (total, section) => total + section.fields.length,
    0,
  );
  const canAddExtraField = extraEntries.every((section) =>
    section.fields.every((field) => field.name.trim() && field.value.trim()),
  );
  const extraFieldPageCount = Math.max(
    1,
    Math.ceil(extraFieldCount / extraFieldPageSize),
  );
  const currentExtraFieldPage = Math.min(extraFieldPage, extraFieldPageCount);
  const visibleExtraFields = extraEntries.flatMap((section, sectionIndex) =>
    section.fields.map((field, fieldIndex) => ({
      field,
      sectionIndex,
      fieldIndex,
    })),
  );
  const currentPageExtraFields = visibleExtraFields.slice(
    (currentExtraFieldPage - 1) * extraFieldPageSize,
    currentExtraFieldPage * extraFieldPageSize,
  );
  const visibleExtraSections = currentPageExtraFields.reduce<
    {
      section: ExtraEntry;
      index: number;
      fields: { field: ExtraField; fieldIndex: number }[];
    }[]
  >((visible, item) => {
    let group = visible.find(({ index }) => index === item.sectionIndex);
    if (!group) {
      group = {
        section: extraEntries[item.sectionIndex],
        index: item.sectionIndex,
        fields: [],
      };
      visible.push(group);
    }
    group.fields.push({
      field: item.field,
      fieldIndex: item.fieldIndex,
    });
    return visible;
  }, []);
  const liveSnapshot = data.fleetSnapshot;
  const liveSummary = [
    {
      label: 'Loading',
      count:
        liveSnapshot.skidsLoading.customer.length +
        liveSnapshot.skidsLoading.gastech.length,
      target: {
        kind: 'skids',
        owner: 'all',
        state: 'loading',
      } as const,
    },
    {
      label: 'On hold',
      count: liveSnapshot.skidsOnHold.length,
      target: { kind: 'skids', owner: 'all', state: 'on_hold' } as const,
    },
    {
      label: 'Customer loaded',
      count: liveSnapshot.skidsLoaded.customer.length,
      target: {
        kind: 'skids',
        owner: 'customer',
        state: 'loaded',
      } as const,
    },
    {
      label: 'Company loaded',
      count:
        liveSnapshot.skidsLoaded.gastech.length +
        liveSnapshot.newLoadedSkids.length,
      target: {
        kind: 'skids',
        owner: 'company',
        state: 'loaded',
      } as const,
    },
    {
      label: 'Empty',
      count:
        liveSnapshot.skidsEmpty.customer.length +
        liveSnapshot.skidsEmpty.gastech.length,
      target: { kind: 'skids', owner: 'all', state: 'empty' } as const,
    },
    {
      label: 'Washing',
      count: liveSnapshot.skidsForWashing.length,
      target: {
        kind: 'skids',
        owner: 'company',
        state: 'washing',
      } as const,
    },
    {
      label: 'Skid maintenance',
      count: liveSnapshot.maintenance.skids.length,
      target: {
        kind: 'skids',
        owner: 'company',
        state: 'maintenance',
      } as const,
    },
    {
      label: 'Truck maintenance',
      count: liveSnapshot.maintenance.trucks.length,
      target: { kind: 'trucks', state: 'maintenance' } as const,
    },
    {
      label: 'Trucks on ground',
      count: liveSnapshot.trucksOnGround.length,
      target: { kind: 'trucks', state: 'available' } as const,
    },
    {
      label: 'Standby trucks',
      count: liveSnapshot.standbyTrucks.length,
      target: { kind: 'trucks', state: 'standby' } as const,
    },
    {
      label: 'In transit',
      count: liveSnapshot.trucksInTransit.length,
      target: { kind: 'trucks', state: 'in_transit' } as const,
    },
    {
      label: 'Returning',
      count: liveSnapshot.returningTrucks.length,
      target: { kind: 'trucks', state: 'returning' } as const,
    },
  ];

  function openSnapshotTarget(target: SnapshotAssetTarget) {
    setAssetKind(target.kind);
    if (target.kind === 'skids') {
      setSkidOwner(target.owner);
      setSkidAssetState(target.state);
      setSkidPage(1);
    } else {
      setTruckAssetState(target.state);
      setVisibleTruckCount(12);
    }
    shouldScrollToAssetsRef.current = true;
    setActiveTab('assets');
  }

  function navigateToAssets() {
    shouldScrollToAssetsRef.current = true;
    setActiveTab('assets');
  }

  useEffect(() => {
    if (extraFieldPage > extraFieldPageCount) {
      setExtraFieldPage(extraFieldPageCount);
    }
  }, [extraFieldPage, extraFieldPageCount, setExtraFieldPage]);

  if (!hasDraftHydrated || !reportDraft.initialized) {
    return (
      <div
        aria-live="polite"
        className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm text-[var(--muted)] shadow-sm"
      >
        Restoring saved Plant Status workspace…
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <nav
        role="tablist"
        aria-label="Plant status workspace"
        className="sticky top-[67px] z-20 grid grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-sm sm:static"
      >
        {(
          [
            ['overview', 'Overview'],
            ['assets', 'Assets & status'],
            ['report', 'Report & WhatsApp'],
          ] as const
        ).map(([tab, label]) => (
          <button
            key={tab}
            id={`plant-status-tab-${tab}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            aria-controls={`plant-status-${tab}`}
            onClick={() => setActiveTab(tab)}
            className={`min-h-11 w-full min-w-0 rounded-lg px-1 text-xs font-semibold leading-tight transition sm:min-h-10 sm:px-4 sm:text-sm ${
              activeTab === tab
                ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-sm'
                : 'text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--fg)]'
            }`}
          >
            <span className="sm:hidden">
              {tab === 'overview'
                ? 'Overview'
                : tab === 'assets'
                  ? 'Assets'
                  : 'Report'}
            </span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </nav>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void refreshDashboard()}
          disabled={refreshing}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold hover:bg-[var(--bg)] disabled:opacity-50"
        >
          {refreshing ? (
            <LoaderCircle
              aria-hidden="true"
              size={14}
              className="animate-spin"
            />
          ) : null}
          Refresh status
        </button>
      </div>

      {activeTab === 'overview' ? (
        <section
          id="plant-status-overview"
          role="tabpanel"
          aria-labelledby="plant-status-tab-overview"
          className="space-y-4 sm:space-y-5"
        >
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            {[
              {
                label: 'Skids dispatched today',
                value: data.dailyDispatchSummary.totalSkidsDispatched,
                detail: `${data.dailyDispatchSummary.companySkidsDispatched} company · ${data.dailyDispatchSummary.customerSkidsDispatched} customer`,
              },
              {
                label: 'Customers served today',
                value: data.dailyDispatchSummary.customersServed,
                detail: 'Customer skid dispatches',
              },
              {
                label: 'Assets represented',
                value: totalAssets,
                detail: 'Company · customer · trucks',
              },
              {
                label: 'Live customer skids',
                value: data.customerSkidLoadings.length,
                detail: 'Currently at the plant',
              },
            ].map((stat) => (
              <article
                key={stat.label}
                className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm sm:rounded-2xl sm:p-4"
              >
                <p className="text-[10px] font-semibold uppercase leading-tight tracking-wide text-[var(--muted)] sm:text-xs">
                  {stat.label}
                </p>
                <p className="mt-1 text-2xl font-bold tracking-tight sm:mt-2 sm:text-3xl">
                  {stat.value}
                </p>
                <p className="mt-0.5 text-[10px] leading-tight text-[var(--muted)] sm:mt-1 sm:text-xs">
                  {stat.detail}
                </p>
              </article>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] sm:gap-5">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight">
                    Live plant snapshot
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Current asset counts by report section.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={navigateToAssets}
                  className="min-h-9 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold hover:bg-[var(--bg)]"
                >
                  Manage assets
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {liveSummary.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => openSnapshotTarget(item.target)}
                    aria-label={`${item.count} ${item.label}. View matching assets.`}
                    className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-left transition hover:border-[var(--brand)]/50 hover:bg-[var(--card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <span className="block text-xs font-medium text-[var(--muted)]">
                      {item.label}
                    </span>
                    <span className="mt-1 block text-xl font-bold">
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight">
                    WhatsApp report
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Preview the current live status or edit report details.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void copyReport()}
                    disabled={reportDirty}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold hover:bg-[var(--bg)] disabled:opacity-50"
                  >
                    <Clipboard aria-hidden="true" size={14} />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('report')}
                    className="min-h-9 rounded-lg bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-foreground)] hover:opacity-90"
                  >
                    Edit report
                  </button>
                </div>
              </div>
              {reportDirty ? (
                <p className="mb-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                  Report edits are unsaved; save them in Report &amp; WhatsApp
                  before copying.
                </p>
              ) : null}
              <pre className="max-h-[34rem] overflow-auto whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-[11px] leading-5 text-[var(--fg)] sm:p-4 sm:text-xs">
                {reportPreviewMessage}
              </pre>
            </div>
          </div>
        </section>
      ) : null}

      {activeTab !== 'overview' ? (
        <section
          id={`plant-status-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`plant-status-tab-${activeTab}`}
          className={activeTab === 'assets' ? 'space-y-5' : 'block'}
        >
          {activeTab === 'assets' ? (
            <div className="space-y-5">
              <dialog
                ref={assetEditorDialogRef}
                aria-modal="true"
                aria-labelledby="plant-status-asset-editor-title"
                onClose={() => {
                  if (selectedSkid || selectedTruck) clearSelection();
                }}
                className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] p-0 text-[var(--fg)] shadow-2xl backdrop:bg-black/50"
              >
                {selectedSkid && skidDraft ? (
                  <div className="rounded-2xl p-4 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand)]">
                          Update skid
                        </p>
                        <h3
                          id="plant-status-asset-editor-title"
                          className="mt-1 text-lg font-bold"
                        >
                          {selectedSkid.skidNum}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--bg)]"
                        aria-label="Close skid editor"
                      >
                        <X aria-hidden="true" size={17} />
                      </button>
                    </div>
                    <div className="mt-4 grid grid-cols-1 gap-2 min-[375px]:grid-cols-2 sm:gap-3">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                          Loading state
                        </span>
                        <select
                          className={readInputClass()}
                          value={skidDraft.state}
                          onChange={(event) =>
                            updateSkidDraft(
                              'state',
                              event.target.value as SkidDraft['state'],
                            )
                          }
                        >
                          <option value="empty">Empty</option>
                          <option
                            value="loading"
                            disabled={skidDraft.isForWashing}
                          >
                            Loading
                          </option>
                          <option
                            value="on_hold"
                            disabled={skidDraft.isForWashing}
                          >
                            On hold
                          </option>
                          <option value="loaded">Loaded</option>
                        </select>
                      </label>
                      <div className="space-y-2 pt-5">
                        {selectedSkid.customerId === null ? (
                          <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                            <input
                              type="checkbox"
                              checked={skidDraft.isForWashing}
                              disabled={
                                skidDraft.state === 'loading' ||
                                skidDraft.state === 'on_hold'
                              }
                              onChange={(event) =>
                                updateSkidDraft(
                                  'isForWashing',
                                  event.target.checked,
                                )
                              }
                              className="size-4 accent-[var(--brand)]"
                            />
                            For washing
                          </label>
                        ) : null}
                        <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                          <input
                            type="checkbox"
                            checked={skidDraft.isInMaintenance}
                            onChange={(event) =>
                              updateSkidDraft(
                                'isInMaintenance',
                                event.target.checked,
                              )
                            }
                            className="size-4 accent-[var(--brand)]"
                          />
                          In maintenance
                        </label>
                      </div>
                    </div>
                    {skidDraft.isForWashing &&
                    (skidDraft.state === 'loading' ||
                      skidDraft.state === 'on_hold') ? (
                      <p className="mt-2 text-xs text-[var(--critical)]">
                        Turn off Washing before selecting Loading or On hold.
                      </p>
                    ) : null}
                    {skidDraft.isInMaintenance ? (
                      <label className="mt-3 block">
                        <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                          Maintenance note (required)
                        </span>
                        <textarea
                          className={`${readInputClass()} min-h-20 resize-y`}
                          value={skidDraft.maintenanceNote}
                          onChange={(event) =>
                            updateSkidDraft(
                              'maintenanceNote',
                              event.target.value,
                            )
                          }
                          maxLength={2000}
                        />
                      </label>
                    ) : null}
                    {skidDraft.isForWashing && skidDraft.isInMaintenance ? (
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        The report will place this skid under{' '}
                        <strong>
                          {skidDraft.plantStatusPriority === 'washing'
                            ? 'Washing'
                            : 'Maintenance'}
                        </strong>
                        ; both conditions remain visible.
                      </p>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void saveSkidUpdate()}
                      disabled={savingAsset || !skidHasChanges()}
                      className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-[var(--brand-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                      {savingAsset ? (
                        <LoaderCircle
                          aria-hidden="true"
                          size={16}
                          className="animate-spin"
                        />
                      ) : null}
                      Save skid status
                    </button>
                  </div>
                ) : null}

                {selectedTruck ? (
                  <div className="rounded-2xl p-4 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand)]">
                          Update truck
                        </p>
                        <h3
                          id="plant-status-asset-editor-title"
                          className="mt-1 text-lg font-bold"
                        >
                          {selectedTruck.truckNum}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--bg)]"
                        aria-label="Close truck editor"
                      >
                        <X aria-hidden="true" size={17} />
                      </button>
                    </div>
                    <label className="mt-4 block">
                      <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                        Truck status
                      </span>
                      <select
                        className={readInputClass()}
                        value={truckEditorStatus}
                        onChange={(event) =>
                          setTruckEditorStatus(
                            event.target.value as typeof truckEditorStatus,
                          )
                        }
                      >
                        <option value="available">Available</option>
                        <option value="standby">Standby</option>
                        <option value="maintenance">Maintenance</option>
                      </select>
                    </label>
                    {truckEditorStatus === 'maintenance' ? (
                      <label className="mt-3 block">
                        <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                          Maintenance note (required)
                        </span>
                        <textarea
                          className={`${readInputClass()} min-h-20 resize-y`}
                          value={truckMaintenanceNote}
                          onChange={(event) =>
                            setTruckMaintenanceNote(event.target.value)
                          }
                          maxLength={2000}
                        />
                      </label>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void saveTruckUpdate()}
                      disabled={savingAsset || !truckHasChanges()}
                      className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-[var(--brand-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                      {savingAsset ? (
                        <LoaderCircle
                          aria-hidden="true"
                          size={16}
                          className="animate-spin"
                        />
                      ) : null}
                      Save truck status
                    </button>
                  </div>
                ) : null}
              </dialog>

              <details className="rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-sm">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block text-lg font-bold tracking-tight">
                      Add customer skid
                    </span>
                    <span className="mt-1 block text-sm text-[var(--muted)]">
                      Register an arrival; customer locations aren’t tracked.
                    </span>
                  </span>
                  <Plus
                    aria-hidden="true"
                    size={18}
                    className="shrink-0 text-[var(--brand)]"
                  />
                </summary>
                <div className="border-t border-[var(--border)] p-4 sm:p-5">
                  <form onSubmit={(event) => void addCustomerSkid(event)}>
                    <div className="grid grid-cols-1 gap-2 min-[375px]:grid-cols-2 sm:grid-cols-3 sm:gap-3">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                          Skid number (digits only)
                        </span>
                        <input
                          ref={customerNumberRef}
                          className={readInputClass()}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={customerSkidNum}
                          onChange={(event) => {
                            setCustomerDraft({
                              skidNum: event.target.value,
                              name: '',
                              nameWasEdited: false,
                            });
                            setLastCustomerName(null);
                          }}
                          required
                          maxLength={100}
                          autoComplete="off"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                          Customer name
                        </span>
                        <input
                          className={readInputClass()}
                          type="text"
                          value={customerName}
                          onChange={(event) =>
                            setCustomerName(event.target.value)
                          }
                          required
                          maxLength={255}
                          autoComplete="off"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                          Initial state
                        </span>
                        <select
                          className={readInputClass()}
                          value={customerDraft.state}
                          onChange={(event) => {
                            if (isCustomerSkidState(event.target.value)) {
                              setCustomerDraft({ state: event.target.value });
                            }
                          }}
                        >
                          <option value="empty">Empty</option>
                          <option value="loading">Loading</option>
                          <option value="on_hold">On hold</option>
                          <option value="loaded">Loaded</option>
                        </select>
                      </label>
                    </div>
                    {lastCustomerName ? (
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        Previous visit: <strong>{lastCustomerName}</strong>
                        {customerName !== lastCustomerName ? (
                          <button
                            type="button"
                            onClick={() =>
                              setCustomerDraft({
                                name: lastCustomerName,
                                nameWasEdited: false,
                              })
                            }
                            className="ml-2 font-semibold text-[var(--brand)] underline underline-offset-2"
                          >
                            Use this name
                          </button>
                        ) : null}
                      </p>
                    ) : null}
                    <button
                      type="submit"
                      disabled={addingCustomerSkid}
                      className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-[var(--brand-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {addingCustomerSkid ? (
                        <LoaderCircle
                          aria-hidden="true"
                          size={16}
                          className="animate-spin"
                        />
                      ) : (
                        <Plus aria-hidden="true" size={16} />
                      )}
                      Add to live status
                    </button>
                  </form>
                </div>
              </details>
            </div>
          ) : null}

          {activeTab === 'report' ? (
            <div className="space-y-5">
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold tracking-tight">
                      Current plant report
                    </h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Preview updates as you edit; save to publish it.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyReport()}
                    disabled={reportDirty}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm font-semibold transition hover:border-[var(--brand)]/50 disabled:cursor-not-allowed disabled:opacity-50"
                    title={
                      reportDirty
                        ? 'Save report changes before copying'
                        : 'Copy WhatsApp report'
                    }
                  >
                    <Clipboard aria-hidden="true" size={16} />
                    Copy report
                  </button>
                </div>

                <form onSubmit={(event) => void saveReport(event)}>
                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    <MetricInput
                      label="Inlet pressure"
                      value={metrics.inletPressureBar}
                      onChange={(value) =>
                        updateMetric('inletPressureBar', value)
                      }
                      suffix="bar"
                    />
                    <MetricInput
                      label="Skid loading pressure"
                      value={metrics.loadingPressureBar}
                      onChange={(value) =>
                        updateMetric('loadingPressureBar', value)
                      }
                      suffix="bar"
                    />
                  </div>

                  <details
                    ref={compressorDetailsRef}
                    className="mt-5 rounded-xl border border-[var(--border)]"
                  >
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                      <span>
                        <span className="block text-sm font-bold">
                          Working compressors
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--muted)]">
                          10 fixed units ·{' '}
                          {compressors.filter((item) => item.on).length} on
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-lg text-[var(--muted)]"
                      >
                        +
                      </span>
                    </summary>
                    <div className="grid grid-cols-1 gap-2 border-t border-[var(--border)] p-2 min-[375px]:grid-cols-2 sm:gap-3 sm:p-3">
                      {compressors.map((entry, index) => (
                        <article
                          key={entry.number}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-bold">
                              COMPRESSOR {entry.number}
                            </h4>
                            <div
                              role="group"
                              aria-label={`Compressor ${entry.number} status`}
                              className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--card)] p-1"
                            >
                              {([true, false] as const).map((isOn) => (
                                <button
                                  key={String(isOn)}
                                  type="button"
                                  aria-pressed={entry.on === isOn}
                                  onClick={() => {
                                    setCompressors((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? { ...item, on: isOn }
                                          : item,
                                      ),
                                    );
                                    setExtraFieldPage(
                                      Math.ceil(
                                        (extraFieldCount + 1) /
                                          extraFieldPageSize,
                                      ),
                                    );
                                    markReportDirty();
                                  }}
                                  className={`min-h-8 min-w-14 rounded-md px-2 text-xs font-bold transition ${
                                    entry.on === isOn
                                      ? isOn
                                        ? 'bg-emerald-700 text-white'
                                        : 'bg-[var(--muted)] text-white'
                                      : 'text-[var(--muted)] hover:bg-[var(--bg)]'
                                  }`}
                                >
                                  {isOn ? 'ON' : 'OFF'}
                                </button>
                              ))}
                            </div>
                          </div>
                          <label className="mt-3 block">
                            <span className="mb-1 block text-xs font-medium text-[var(--muted)]">
                              Status note
                            </span>
                            <input
                              className={`${readInputClass()} min-h-10`}
                              aria-label={`Compressor ${entry.number} note`}
                              placeholder="Optional note"
                              value={entry.note}
                              onChange={(event) => {
                                const note = event.target.value;
                                setCompressors((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? { ...item, note }
                                      : item,
                                  ),
                                );
                                markReportDirty();
                              }}
                              maxLength={255}
                            />
                          </label>
                        </article>
                      ))}
                    </div>
                  </details>

                  <details
                    ref={extraFieldsDetailsRef}
                    className="mt-5 rounded-xl border border-[var(--border)]"
                  >
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                      <span>
                        <span className="block text-sm font-bold">
                          Additional report fields
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--muted)]">
                          {extraFieldCount} fields across {extraEntries.length}{' '}
                          sections
                        </span>
                      </span>
                    </summary>
                    <div className="border-t border-[var(--border)] p-3">
                      <AssetCategoryPagination
                        label="Additional report sections"
                        itemLabel="sections"
                        page={currentExtraFieldPage}
                        pageCount={extraFieldPageCount}
                        pageSize={extraFieldPageSize}
                        totalItems={extraEntries.length}
                        onPageChange={setExtraFieldPage}
                        onPageSizeChange={setExtraFieldPageSize}
                      />
                      <div className="mb-2 flex justify-end">
                        <button
                          type="button"
                          disabled={!canAddExtraField}
                          onClick={() => {
                            setExtraEntries((current) => [
                              ...current,
                              createExtraEntry(),
                            ]);
                            setExtraFieldPage(
                              Math.ceil(
                                (extraFieldCount + 1) / extraFieldPageSize,
                              ),
                            );
                            markReportDirty();
                          }}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--brand-soft)] disabled:cursor-not-allowed disabled:opacity-40"
                          title="Add a new report section"
                        >
                          <Plus aria-hidden="true" size={14} />
                          Add section
                        </button>
                      </div>
                      {visibleExtraSections.length ? (
                        <div className="space-y-3">
                          {visibleExtraSections.map(
                            ({ section, index, fields }) => (
                              <section
                                key={section.id}
                                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    className={`${readInputClass()} min-w-0 flex-1`}
                                    aria-label={`Section ${index + 1} header`}
                                    placeholder="Section header (optional)"
                                    value={section.header}
                                    onChange={(event) => {
                                      const header = event.target.value;
                                      setExtraEntries((current) =>
                                        current.map((item, itemIndex) =>
                                          itemIndex === index
                                            ? { ...item, header }
                                            : item,
                                        ),
                                      );
                                      markReportDirty();
                                    }}
                                  />
                                  <button
                                    type="button"
                                    aria-label={`Move section ${index + 1} up`}
                                    title="Move section up"
                                    disabled={index === 0}
                                    onClick={() => moveExtraSection(index, -1)}
                                    className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--card)] disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <ArrowUp aria-hidden="true" size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Move section ${index + 1} down`}
                                    title="Move section down"
                                    disabled={index === extraEntries.length - 1}
                                    onClick={() => moveExtraSection(index, 1)}
                                    className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--card)] disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <ArrowDown aria-hidden="true" size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Remove section ${index + 1}`}
                                    title="Remove section"
                                    onClick={() => removeExtraSection(index)}
                                    className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:border-[var(--critical)]/40 hover:text-[var(--critical)]"
                                  >
                                    <Trash2 aria-hidden="true" size={15} />
                                  </button>
                                </div>
                                <div className="mt-3 space-y-2">
                                  {fields.map(({ field, fieldIndex }) => (
                                    <div
                                      key={field.id}
                                      className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto_auto]"
                                    >
                                      <input
                                        className={readInputClass()}
                                        aria-label={`Section ${index + 1} field ${fieldIndex + 1} name`}
                                        placeholder="Field name"
                                        value={field.name}
                                        onChange={(event) =>
                                          updateExtraField(index, fieldIndex, {
                                            name: event.target.value,
                                          })
                                        }
                                      />
                                      <input
                                        className={readInputClass()}
                                        aria-label={`Section ${index + 1} field ${fieldIndex + 1} value`}
                                        placeholder="Value"
                                        value={field.value}
                                        onChange={(event) =>
                                          updateExtraField(index, fieldIndex, {
                                            value: event.target.value,
                                          })
                                        }
                                      />
                                      <button
                                        type="button"
                                        aria-label={`Move field ${fieldIndex + 1} in section ${index + 1} up`}
                                        title="Move field up"
                                        disabled={
                                          index === 0 && fieldIndex === 0
                                        }
                                        onClick={() =>
                                          moveExtraField(index, fieldIndex, -1)
                                        }
                                        className="grid size-10 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--card)] disabled:cursor-not-allowed disabled:opacity-40"
                                      >
                                        <ArrowUp aria-hidden="true" size={16} />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Move field ${fieldIndex + 1} in section ${index + 1} down`}
                                        title="Move field down"
                                        disabled={
                                          index === extraEntries.length - 1 &&
                                          fieldIndex ===
                                            section.fields.length - 1
                                        }
                                        onClick={() =>
                                          moveExtraField(index, fieldIndex, 1)
                                        }
                                        className="grid size-10 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--card)] disabled:cursor-not-allowed disabled:opacity-40"
                                      >
                                        <ArrowDown
                                          aria-hidden="true"
                                          size={16}
                                        />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Remove field ${fieldIndex + 1} from section ${index + 1}`}
                                        title="Remove field"
                                        onClick={() =>
                                          removeExtraField(index, fieldIndex)
                                        }
                                        className="grid size-10 justify-self-end place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] hover:border-[var(--critical)]/40 hover:text-[var(--critical)]"
                                      >
                                        <Trash2 aria-hidden="true" size={15} />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  disabled={!canAddExtraField}
                                  onClick={() => {
                                    setExtraEntries((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? {
                                              ...item,
                                              fields: [
                                                ...item.fields,
                                                createExtraField(),
                                              ],
                                            }
                                          : item,
                                      ),
                                    );
                                    markReportDirty();
                                  }}
                                  className="mt-3 inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--card)] disabled:cursor-not-allowed disabled:opacity-40"
                                  title={
                                    canAddExtraField
                                      ? 'Add a field to this section'
                                      : 'Complete all existing fields first'
                                  }
                                >
                                  <Plus aria-hidden="true" size={14} />
                                  Add field to section
                                </button>
                              </section>
                            ),
                          )}
                        </div>
                      ) : (
                        <p className="rounded-lg border border-dashed border-[var(--border)] p-3 text-sm text-[var(--muted)]">
                          No custom report sections yet.
                        </p>
                      )}
                    </div>
                  </details>

                  <label className="mt-5 block">
                    <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                      Report notes
                    </span>
                    <textarea
                      className={`${readInputClass()} min-h-20 resize-y`}
                      value={reportNotes}
                      onChange={(event) => {
                        setReportNotes(event.target.value);
                        markReportDirty();
                      }}
                      maxLength={4000}
                    />
                  </label>

                  <label className="mt-4 block">
                    <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">
                      Logistics officer on duty
                    </span>
                    <input
                      className={readInputClass()}
                      value={officers}
                      onChange={(event) => {
                        setOfficers(event.target.value);
                        markReportDirty();
                      }}
                      required
                      maxLength={255}
                    />
                  </label>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={savingReport || !reportDirty}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-[var(--brand-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {savingReport ? (
                        <LoaderCircle
                          aria-hidden="true"
                          size={16}
                          className="animate-spin"
                        />
                      ) : (
                        <Check aria-hidden="true" size={16} />
                      )}
                      Save report &amp; refresh preview
                    </button>
                    {reportDirty ? (
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        Unsaved report changes
                      </span>
                    ) : null}
                    {reportDirty && !canAddExtraField ? (
                      <span className="text-xs text-amber-700 dark:text-amber-300">
                        Complete or remove unfinished additional report fields
                        before saving.
                      </span>
                    ) : null}
                  </div>
                </form>

                <details
                  ref={previewDetailsRef}
                  className="mt-5 rounded-xl border border-[var(--border)]"
                >
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                    <span className="text-sm font-bold">WhatsApp preview</span>
                    <span className="text-xs text-[var(--muted)]">
                      {refreshing ? 'Refreshing…' : 'View message'}
                    </span>
                  </summary>
                  <div className="border-t border-[var(--border)] p-3">
                    <div className="mb-2">
                      <h3 className="text-sm font-bold">WhatsApp preview</h3>
                    </div>
                    {reportDirty ? (
                      <p className="mb-2 text-xs text-amber-700 dark:text-amber-300">
                        Preview includes unsaved changes; save the report to
                        publish them.
                      </p>
                    ) : null}
                    <pre className="max-h-[34rem] overflow-auto whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-[11px] leading-5 text-[var(--fg)] sm:p-4 sm:text-xs">
                      {reportPreviewMessage}
                    </pre>
                  </div>
                </details>
              </section>
            </div>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'assets' ? (
        <section
          ref={assetPanelRef}
          id="plant-status-asset-browser"
          className="scroll-mt-36 space-y-4"
        >
          <header className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
            <h1 className="text-lg font-bold tracking-tight">
              Assets &amp; status
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Browse skids and trucks separately. Each list has its own status
              filter and progressive loading.
            </p>
          </header>

          <FilterChoiceGroup
            label="Asset group"
            value={assetKind}
            options={[
              { value: 'skids', label: 'Skids' },
              { value: 'trucks', label: 'Trucks' },
            ]}
            onChange={setAssetKind}
          />

          {assetKind === 'skids' ? (
            <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
              <label className="block text-xs font-semibold">
                Find a plant skid to edit
                <SearchableSelect
                  id="plant-status-skid-search"
                  label="Plant skid"
                  options={plantSkidSearchOptions}
                  value=""
                  placeholder="Search skids by number"
                  openOnType
                  onChange={(value) => {
                    if (value.startsWith('registered:')) {
                      const skidId = value.slice('registered:'.length);
                      const skid = plantSkids.find(
                        (item) => item.id === skidId,
                      );
                      if (skid) selectSkid(skid);
                      return;
                    }

                    if (!value.startsWith('customer-loading:')) return;
                    const loadingId = value.slice('customer-loading:'.length);
                    const loading = data.customerSkidLoadings.find(
                      (item) => item.id === loadingId,
                    );
                    if (!loading) return;

                    const matchingRegisteredCustomerSkids = plantSkids.filter(
                      (skid) =>
                        skid.customerId !== null &&
                        plantSkidMatchesStatus(skid, loading.state),
                    ).length;
                    const matchingCustomerLoadings =
                      data.customerSkidLoadings.filter(
                        (item) => item.state === loading.state,
                      );
                    const loadingIndex = matchingCustomerLoadings.findIndex(
                      (item) => item.id === loading.id,
                    );
                    const targetIndex =
                      matchingRegisteredCustomerSkids + loadingIndex;

                    pendingAssetScrollId.current = loading.id;
                    setSkidOwner('customer');
                    setSkidAssetState(loading.state);
                    setSkidPage(
                      Math.floor(targetIndex / PLANT_ASSET_SKID_PAGE_SIZE) + 1,
                    );
                  }}
                />
              </label>
              <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 sm:p-4">
                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
                    Skid owner
                  </p>
                  <FilterChoiceGroup
                    label="Skid owner"
                    value={skidOwner}
                    options={[
                      { value: 'all', label: 'All skids' },
                      { value: 'company', label: 'Company' },
                      { value: 'customer', label: 'Customer' },
                    ]}
                    onChange={(owner) => {
                      setSkidOwner(owner);
                      if (
                        owner === 'customer' &&
                        skidAssetState === 'washing'
                      ) {
                        setSkidAssetState('all');
                      }
                      setSkidPage(1);
                    }}
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
                    Skid state
                  </p>
                  <FilterChoiceGroup
                    label="Skid state"
                    value={skidAssetState}
                    options={[
                      { value: 'all', label: 'All states' },
                      { value: 'loading', label: 'Loading' },
                      { value: 'on_hold', label: 'On hold' },
                      { value: 'loaded', label: 'Loaded' },
                      { value: 'empty', label: 'Empty' },
                      ...(skidOwner === 'customer'
                        ? []
                        : [{ value: 'washing' as const, label: 'Washing' }]),
                      { value: 'maintenance', label: 'Maintenance' },
                    ]}
                    onChange={(state) => {
                      setSkidAssetState(state);
                      setSkidPage(1);
                    }}
                  />
                </div>
              </div>

              <p className="text-sm text-[var(--muted)]" aria-live="polite">
                {filteredSkidRows.length} matching{' '}
                {filteredSkidRows.length === 1 ? 'skid' : 'skids'}.
              </p>
              {skidOwner !== 'customer' && dispatchError ? (
                <p role="alert" className="text-xs text-[var(--critical)]">
                  Dispatch eligibility could not be checked: {dispatchError}
                </p>
              ) : null}
              {visibleSkidRows.length ? (
                <ul className="grid gap-3 lg:grid-cols-2">
                  {visibleSkidRows.map((row) => {
                    if (row.category === 'customer-loading') {
                      const loading = row.item;
                      return (
                        <li
                          key={`customer-${loading.id}`}
                          id={`plant-status-asset-customer-${loading.id}`}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold">{loading.skidNum}</p>
                              <p className="truncate text-xs text-[var(--muted)]">
                                Customer skid | {loading.customerName}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${statusPillClass(loading.state)}`}
                            >
                              {stateLabel(loading.state)}
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-[var(--muted)]">
                            Arrived {formatTime(loading.arrivedAt)}
                            {loading.loadedAt
                              ? ` | Loaded ${formatTime(loading.loadedAt)}`
                              : ''}
                          </p>
                          <label className="mt-3 block">
                            <span className="sr-only">
                              Status for customer skid {loading.skidNum}
                            </span>
                            <select
                              className={`${readInputClass()} min-h-9 py-1.5 text-xs`}
                              value={loading.state}
                              disabled={customerActionIds.has(loading.id)}
                              onChange={(event) => {
                                if (isCustomerSkidState(event.target.value)) {
                                  void updateCustomerState(
                                    loading.id,
                                    event.target.value,
                                  );
                                }
                              }}
                            >
                              <option value="empty">Empty</option>
                              <option value="loading">Loading</option>
                              <option value="on_hold">On hold</option>
                              <option value="loaded">Loaded</option>
                            </select>
                          </label>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {loading.state === 'loaded' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void dispatchCustomerSkid(
                                    loading.id,
                                    loading.skidNum,
                                  )
                                }
                                disabled={customerActionIds.has(loading.id)}
                                className="min-h-8 rounded-lg bg-emerald-700 px-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                Dispatch &amp; record history
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void removeCustomerSkid(
                                    loading.id,
                                    loading.skidNum,
                                    loading.state,
                                  )
                                }
                                disabled={customerActionIds.has(loading.id)}
                                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--critical)]/30 px-2.5 text-xs font-semibold text-[var(--critical)] hover:bg-[var(--critical)]/5 disabled:opacity-50"
                              >
                                <Trash2 aria-hidden="true" size={13} />
                                Remove
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    }

                    if (row.category === 'registered-customer') {
                      const skid = row.item;
                      return (
                        <li
                          key={`customer-asset-${skid.id}`}
                          id={`plant-status-asset-customer-${skid.id}`}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold">{skid.skidNum}</p>
                              <p className="truncate text-xs text-[var(--muted)]">
                                Customer skid
                                {skid.customerName
                                  ? ` | ${skid.customerName}`
                                  : ''}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${statusPillClass(skid.status)}`}
                            >
                              {stateLabel(skid.state)}
                            </span>
                          </div>
                          {skid.status === 'maintenance' &&
                          skid.maintenanceNote ? (
                            <p className="mt-2 text-xs text-[var(--muted)]">
                              Note: {skid.maintenanceNote}
                            </p>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => selectSkid(skid)}
                            className="mt-3 min-h-8 rounded-lg border border-[var(--border)] px-2.5 text-xs font-semibold hover:bg-[var(--card)]"
                          >
                            Edit
                          </button>
                        </li>
                      );
                    }

                    const skid = row.item;
                    const eligible = dispatchSkids.some(
                      (dispatchSkid) => dispatchSkid.id === skid.id,
                    );
                    return (
                      <li
                        key={`company-${skid.id}`}
                        id={`plant-status-asset-company-${skid.id}`}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-bold">{skid.skidNum}</p>
                            <p className="mt-0.5 text-xs text-[var(--muted)]">
                              Company skid | Report section:{' '}
                              {getSkidSection(skid)}
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-xs ${statusPillClass(skid.state)}`}
                          >
                            {stateLabel(skid.state)}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {skid.isForWashing ? (
                            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-xs text-sky-800 dark:text-sky-300">
                              Washing
                            </span>
                          ) : null}
                          {skid.status === 'maintenance' ? (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-300">
                              Maintenance
                            </span>
                          ) : null}
                          {skid.isNew ? (
                            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--muted)]">
                              New
                            </span>
                          ) : null}
                        </div>
                        {skid.maintenanceNote ? (
                          <p className="mt-2 text-xs text-[var(--muted)]">
                            Note: {skid.maintenanceNote}
                          </p>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => selectSkid(skid)}
                            className="min-h-8 rounded-lg border border-[var(--border)] px-2.5 text-xs font-semibold hover:bg-[var(--card)]"
                          >
                            Edit
                          </button>
                          {eligible ? (
                            <Link
                              href={`/movements/new?type=dispatch&skidId=${encodeURIComponent(skid.id)}`}
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-2.5 text-xs font-semibold text-[var(--brand-foreground)] hover:opacity-90"
                            >
                              <Truck aria-hidden="true" size={13} />
                              Dispatch
                            </Link>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted)]">
                  No skids match these filters.
                </p>
              )}
              {skidPageCount > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p
                    aria-live="polite"
                    className="text-xs font-medium text-[var(--muted)]"
                  >
                    Showing{' '}
                    {(currentSkidPage - 1) * PLANT_ASSET_SKID_PAGE_SIZE + 1}–
                    {Math.min(
                      currentSkidPage * PLANT_ASSET_SKID_PAGE_SIZE,
                      filteredSkidRows.length,
                    )}{' '}
                    of {filteredSkidRows.length} skids
                  </p>
                  <nav
                    aria-label="Plant skid asset pages"
                    className="flex items-center gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setSkidPage(currentSkidPage - 1)}
                      disabled={currentSkidPage === 1}
                      className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <span
                      aria-current="page"
                      className="min-w-20 text-center text-xs font-semibold text-[var(--muted)]"
                    >
                      Page {currentSkidPage} of {skidPageCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSkidPage(currentSkidPage + 1)}
                      disabled={currentSkidPage === skidPageCount}
                      className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Next
                    </button>
                  </nav>
                </div>
              ) : null}
            </section>
          ) : (
            <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
              <label className="block text-xs font-semibold">
                Find a yard truck to edit
                <SearchableSelect
                  id="plant-status-truck-search"
                  label="Yard truck"
                  options={data.plantTrucks.map((truck) => ({
                    value: truck.id,
                    label: `Truck ${truck.truckNum} — ${stateLabel(truck.status)}`,
                  }))}
                  value=""
                  placeholder="Search trucks by number"
                  openOnType
                  onChange={(id) => {
                    const truck = data.plantTrucks.find(
                      (item) => item.id === id,
                    );
                    if (truck) selectTruck(truck);
                  }}
                />
              </label>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 sm:p-4">
                <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
                  Truck status
                </p>
                <FilterChoiceGroup
                  label="Truck status"
                  value={truckAssetState}
                  options={[
                    { value: 'all', label: 'All trucks' },
                    { value: 'available', label: 'On ground' },
                    { value: 'standby', label: 'Standby' },
                    { value: 'maintenance', label: 'Maintenance' },
                    { value: 'in_transit', label: 'In transit' },
                    { value: 'returning', label: 'Returning' },
                  ]}
                  onChange={(state) => {
                    setTruckAssetState(state);
                    setVisibleTruckCount(12);
                  }}
                />
              </div>
              <p className="text-sm text-[var(--muted)]" aria-live="polite">
                {filteredTruckRows.length} matching trucks or movements.
              </p>
              {visibleTruckRows.length ? (
                <ul className="grid gap-3 lg:grid-cols-2">
                  {visibleTruckRows.map((row) => {
                    if (row.kind === 'in_transit') {
                      const movement = row.item;
                      return (
                        <li
                          key={`in-transit-${row.id}`}
                          id={`plant-status-asset-in_transit-${row.id}`}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] text-sm"
                        >
                          <Link
                            href={`/movements?view=active&movementId=${encodeURIComponent(movement.movementId)}`}
                            className="flex min-h-12 items-center justify-between gap-2 rounded-xl p-3 transition hover:bg-[var(--card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                          >
                            <span className="font-semibold">
                              {movement.truckNum}
                            </span>
                            <span className="text-xs text-[var(--muted)]">
                              {movement.customer}
                            </span>
                          </Link>
                        </li>
                      );
                    }
                    if (row.kind === 'returning') {
                      const movement = row.item;
                      return (
                        <li
                          key={`returning-${row.id}`}
                          id={`plant-status-asset-returning-${row.id}`}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] text-sm"
                        >
                          <Link
                            href={`/movements?view=active&movementId=${encodeURIComponent(movement.movementId)}`}
                            className="flex min-h-12 items-center justify-between gap-2 rounded-xl p-3 transition hover:bg-[var(--card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                          >
                            <span className="font-semibold">
                              {movement.truckNum}
                            </span>
                            {movement.returningFrom ? (
                              <span className="text-xs text-[var(--muted)]">
                                {movement.returningFrom}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      );
                    }

                    const truck = row.item;
                    return (
                      <li
                        key={`truck-${truck.id}`}
                        id={`plant-status-asset-truck-${truck.id}`}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold">{truck.truckNum}</p>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-xs ${statusPillClass(truck.status)}`}
                          >
                            {stateLabel(truck.status)}
                          </span>
                        </div>
                        {truck.maintenanceNote ? (
                          <p className="mt-2 text-xs text-[var(--muted)]">
                            Note: {truck.maintenanceNote}
                          </p>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => selectTruck(truck)}
                          className="mt-3 min-h-8 rounded-lg border border-[var(--border)] px-2.5 text-xs font-semibold hover:bg-[var(--card)]"
                        >
                          Edit
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted)]">
                  No trucks match this filter.
                </p>
              )}
              {visibleTruckRows.length < filteredTruckRows.length ? (
                <button
                  type="button"
                  onClick={() => setVisibleTruckCount((count) => count + 12)}
                  className="min-h-10 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold hover:bg-[var(--bg)]"
                >
                  Show 12 more trucks
                </button>
              ) : null}
            </section>
          )}
        </section>
      ) : null}
    </div>
  );
}
