'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@base-ui/react/button';
import { ArrowLeft } from 'lucide-react';
import { MovementTypeSelect } from '@fleet/movements/components';
import { MovementForm } from '@fleet/movements/components';
import type { MovementType } from '@fleet/movements/components';
import { z } from 'zod';
import {
  useMovementFormDraftHydration,
  useMovementFormDraftStore,
  type NewMovementType,
} from '@/stores/movement-form-drafts';
import { subscribeToFleetDataChanges } from '@/lib/events/fleet-data-events';
import { MovementWorkspaceNavigation } from '../MovementWorkspaceNavigation';

const MOVEMENT_TYPES = [
  { value: 'dispatch', label: 'Dispatch' },
  { value: 'service', label: 'Service' },
  { value: 'others', label: 'Other' },
  { value: 'pickup', label: 'Return to plant' },
] satisfies readonly { value: NewMovementType; label: string }[];
const FLEET_DATA_REFRESH_INTERVAL_MS = 30_000;

const movementOptionsDataSchema = z.object({
  trucks: z.array(
    z.object({
      id: z.string(),
      truckNum: z.string(),
      currentLoc: z.string(),
      isAtPlant: z.boolean(),
      geofenceType: z.enum(['plant', 'customer', 'service', 'other']).nullable(),
    }),
  ),
  customers: z.array(z.object({ id: z.string(), name: z.string() })),
  skids: z.array(z.object({ id: z.string(), skidNum: z.string() })),
  returnOriginGeofences: z.array(
    z.object({ id: z.string(), name: z.string() }),
  ),
  returnOriginGeofencesError: z.string().nullable(),
});
const movementOptionsResultSchema = z.discriminatedUnion('success', [
  z.object({ success: z.literal(true), data: movementOptionsDataSchema }),
  z.object({
    success: z.literal(false),
    error: z.object({
      error: z.string(),
      status: z.number(),
      code: z.string().optional(),
    }),
  }),
]);

async function fetchMovementOptions(
  type: 'dispatch' | 'pickup',
): Promise<z.infer<typeof movementOptionsResultSchema>> {
  const response = await fetch(`/api/movements/new-options?type=${type}`, {
    cache: 'no-store',
  });
  const payload: unknown = await response.json();
  const result = movementOptionsResultSchema.safeParse(payload);

  if (!result.success || (!response.ok && result.data.success)) {
    throw new Error('Received an invalid movement options response.');
  }

  return result.data;
}

export default function NewMovementPage() {
  return (
    <Suspense
      fallback={
        <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
          <div className="mx-auto w-full max-w-[1600px] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm text-[var(--muted)] shadow-md sm:p-6">
            Loading movement form…
          </div>
        </main>
      }
    >
      <NewMovementPageContent />
    </Suspense>
  );
}

function NewMovementPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hasHydrated = useMovementFormDraftHydration();
  const savedMovementType = useMovementFormDraftStore(
    (state) => state.newMovementType,
  );
  const setSavedMovementType = useMovementFormDraftStore(
    (state) => state.setNewMovementType,
  );
  const requestedType = MOVEMENT_TYPES.find(
    (movementType) => movementType.value === searchParams.get('type'),
  );
  const preselectedSkidId =
    requestedType?.value === 'dispatch'
      ? (searchParams.get('skidId') ?? undefined)
      : undefined;
  const typeInitialized = useRef(false);
  const [type, setType] = useState<MovementType>(
    requestedType ?? MOVEMENT_TYPES[0],
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadRetryCount, setLoadRetryCount] = useState(0);

  useEffect(() => {
    if (!hasHydrated || typeInitialized.current) return;

    const initialType =
      requestedType ??
      MOVEMENT_TYPES.find(
        (movementType) => movementType.value === savedMovementType,
      ) ??
      MOVEMENT_TYPES[0];
    setType(initialType);
    setSavedMovementType(initialType.value);
    typeInitialized.current = true;
  }, [hasHydrated, requestedType, savedMovementType, setSavedMovementType]);

  const handleTypeChange = (typeValue: string) => {
    if (typeValue === type.value) return;
    setLoading(true);
    setLoadError(null);
    const nextType =
      MOVEMENT_TYPES.find((movementType) => movementType.value === typeValue) ??
      MOVEMENT_TYPES[0];
    setType(nextType);
    setSavedMovementType(nextType.value);
  };
  const [trucks, setTrucks] = useState<
    {
      id: string;
      truckNum: string;
      currentLoc: string;
      isAtPlant: boolean;
      geofenceType: 'plant' | 'customer' | 'service' | 'other' | null;
    }[]
  >([]);
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [skids, setSkids] = useState<{ id: string; skidNum: string }[]>([]);
  const [returnOriginGeofences, setReturnOriginGeofences] = useState<
    { id: string; name: string }[]
  >([]);
  const [returnOriginGeofencesError, setReturnOriginGeofencesError] = useState<
    string | null
  >(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hasHydrated) return;

    let mounted = true;
    async function load() {
      setLoadError(null);
      setReturnOriginGeofencesError(null);

      if (type.value !== 'pickup' && type.value !== 'dispatch') {
        setTrucks([]);
        setCustomers([]);
        setSkids([]);
        setReturnOriginGeofences([]);
        setLoading(false);
        return;
      }

      const result = await fetchMovementOptions(type.value);
      if (!mounted) return;
      if (!result.success) {
        setTrucks([]);
        setCustomers([]);
        setSkids([]);
        setLoadError(result.error.error);
        setLoading(false);
        return;
      }
      setTrucks(result.data.trucks);
      setCustomers(result.data.customers);
      setSkids(result.data.skids);
      if (type.value === 'pickup') {
        setReturnOriginGeofences(result.data.returnOriginGeofences);
        setReturnOriginGeofencesError(result.data.returnOriginGeofencesError);
      }
      setLoading(false);
    }
    void load().catch((caught: unknown) => {
      if (!mounted) return;
      setLoadError(
        caught instanceof Error
          ? caught.message
          : 'Could not load movement options.',
      );
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [hasHydrated, type.value, loadRetryCount]);

  useEffect(() => {
    function refreshWhenReady() {
      if (document.visibilityState !== 'visible') return;
      setLoadRetryCount((count) => count + 1);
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
  }, []);

  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-[1600px]">
        <header className="mb-3 flex flex-col gap-4 sm:mb-4 sm:flex-row sm:items-center sm:gap-6">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
              Movement workspace
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
              New movement
            </h1>
            <p className="mt-1.5 hidden text-sm text-[var(--muted)] sm:block">
              Select a movement type, then complete the labeled fields.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => router.back()}
            className="inline-flex min-h-11 w-fit shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-semibold shadow-sm transition-all duration-100 hover:-translate-y-0.5 hover:border-[var(--brand)]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98]"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            Cancel
          </Button>
        </header>

        <MovementWorkspaceNavigation activeSection="new" />

        <div className="max-w-6xl">
          <section className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-5">
            <div className="mb-3">
              <h2 className="text-base font-bold tracking-tight">
                Movement type
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Choose what this vehicle will be doing.
              </p>
            </div>
            <MovementTypeSelect
              types={MOVEMENT_TYPES}
              onTypeChange={handleTypeChange}
              selectedType={type.value}
            />
          </section>

          {loading ? (
            <section
              aria-live="polite"
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)] shadow-md"
            >
              Loading options…
            </section>
          ) : loadError ? (
            <section
              role="alert"
              className="rounded-2xl border border-[var(--critical)]/40 bg-[var(--card)] p-5 text-sm shadow-md"
            >
              <p>{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setLoadRetryCount((count) => count + 1);
                }}
                className="mt-3 min-h-9 cursor-pointer rounded-lg border border-[var(--border)] px-3 text-sm font-medium hover:bg-[var(--bg)]"
              >
                Try again
              </button>
            </section>
          ) : (
            <MovementForm
              key={type.value}
              type={type}
              trucks={trucks}
              customers={customers}
              skids={skids}
              returnOriginGeofences={returnOriginGeofences}
              returnOriginGeofencesError={returnOriginGeofencesError}
              initialSkidId={preselectedSkidId}
            />
          )}
        </div>
      </div>
    </main>
  );
}
