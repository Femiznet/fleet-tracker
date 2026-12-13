'use server';

import { and, asc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import {
  invalidActionInput,
  type ActionResult,
  unavailableAction,
} from '@/actions/action-result';
import { db } from '@fleet/database';
import { customers, geofenceZones } from '@fleet/database/schema';
import {
  changeDispatchDestination,
  cancelMovement,
  cancelTrip,
  closeAllActiveMovements,
  movementsFeatureAvailable,
  movementsFeatureUnavailableResponse,
  completeMovement,
  createDispatch,
  createServiceOrOthers,
  createPickup,
  getCloseAllMovementsPreview,
  listActiveMovements,
  listMovementHistory,
  manualDispatchAction,
  restartTrip,
  switchDispatchTrackingMode,
} from '@/generated/movements-feature';
import { getMovementActionError } from '@/lib/movements/movement-api-errors';
import {
  completeMovementRequestSchema,
  cancelMovementRequestSchema,
  closeAllActiveMovementsRequestSchema,
  changeDispatchDestinationRequestSchema,
  createDispatchRequestSchema,
  createServiceOrOthersRequestSchema,
  createPickupRequestSchema,
  activeMovementsQuerySchema,
  movementHistoryQuerySchema,
  manualDispatchActionRequestSchema,
  movementIdSchema,
  tripIdSchema,
  trackingModeRequestSchema,
} from '@/lib/validation/movements';
import { revalidatePath } from 'next/cache';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

async function runMovement<T>(
  fallback: string,
  operation: () => Promise<T>,
  includeOverrideFlag = false,
  revalidatedPaths: readonly Parameters<typeof revalidatePath>[0][] = [
    '/plant-status',
  ],
): Promise<ActionResult<T>> {
  try {
    await requireAuthenticatedUser();
    const data = await operation();
    for (const path of revalidatedPaths) {
      revalidatePath(path);
    }
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: getMovementActionError(error, fallback, includeOverrideFlag),
    };
  }
}

async function runMovementQuery<T>(
  fallback: string,
  operation: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    await requireAuthenticatedUser();
    return { success: true, data: await operation() };
  } catch (error) {
    return {
      success: false,
      error: getMovementActionError(error, fallback),
    };
  }
}

export async function listActiveMovementsAction(
  input: unknown = {},
): Promise<ActionResult<Awaited<ReturnType<typeof listActiveMovements>>>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsed = activeMovementsQuerySchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid active movement query');
  }

  return runMovementQuery('Failed to fetch active movements', () =>
    listActiveMovements(parsed.data),
  );
}

export async function listReturnOriginGeofencesAction(): Promise<
  ActionResult<{ id: string; name: string }[]>
> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  return runMovementQuery(
    'Failed to fetch return origin geofences',
    async () => {
      const rows = await db
        .select({
          id: geofenceZones.id,
          name: geofenceZones.geofenceName,
        })
        .from(geofenceZones)
        .where(
          and(
            isNotNull(geofenceZones.geofenceName),
            ne(geofenceZones.type, 'plant'),
            sql`TRIM(${geofenceZones.geofenceName}) <> ''`,
          ),
        )
        .orderBy(asc(geofenceZones.geofenceName));

      return rows.flatMap(({ id, name }) =>
        name?.trim() ? [{ id, name: name.trim() }] : [],
      );
    },
  );
}

export async function listDispatchDestinationCustomersAction(): Promise<
  ActionResult<{ id: string; name: string; geofenceName: string }[]>
> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  return runMovementQuery(
    'Failed to fetch active customer geofences',
    async () => {
      const rows = await db
        .select({
          id: customers.id,
          name: customers.name,
          geofenceName: customers.geofenceName,
        })
        .from(customers)
        .innerJoin(
          geofenceZones,
          sql`UPPER(TRIM(${customers.geofenceName})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
        )
        .where(
          and(
            eq(customers.isActive, true),
            eq(geofenceZones.type, 'customer'),
            isNotNull(geofenceZones.geofenceName),
            sql`TRIM(${geofenceZones.geofenceName}) <> ''`,
          ),
        )
        .orderBy(asc(customers.name));

      return rows.flatMap(({ id, name, geofenceName }) =>
        geofenceName?.trim()
          ? [{ id, name, geofenceName: geofenceName.trim() }]
          : [],
      );
    },
  );
}

export async function listMovementHistoryAction(
  input: unknown = {},
): Promise<ActionResult<Awaited<ReturnType<typeof listMovementHistory>>>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsed = movementHistoryQuerySchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid movement history query');
  }

  const { fromDate, toDate, ...filters } = parsed.data;
  const from = fromDate ? new Date(`${fromDate}T00:00:00.000Z`) : undefined;
  const toExclusive = toDate ? new Date(`${toDate}T00:00:00.000Z`) : undefined;
  toExclusive?.setUTCDate(toExclusive.getUTCDate() + 1);

  return runMovementQuery('Failed to fetch movement history', () =>
    listMovementHistory({
      ...filters,
      ...(from ? { from } : {}),
      ...(toExclusive ? { toExclusive } : {}),
    }),
  );
}

export async function createDispatchAction(
  input: unknown,
): Promise<ActionResult<{ movementId: string }>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsed = createDispatchRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid dispatch request');
  }

  return runMovement('Failed to create dispatch', async () => ({
    movementId: await createDispatch(parsed.data),
  }));
}

export async function createServiceOrOthersAction(
  input: unknown,
): Promise<ActionResult<{ movementId: string }>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsed = createServiceOrOthersRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid service movement request');
  }

  return runMovement('Failed to create service movement', async () => ({
    movementId: await createServiceOrOthers(parsed.data),
  }));
}

export async function createPickupAction(
  input: unknown,
): Promise<ActionResult<{ movementId: string }>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsed = createPickupRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid return trip request');
  }

  return runMovement(
    'Failed to start return trip',
    async () => ({ movementId: await createPickup(parsed.data) }),
    true,
  );
}

export async function completeMovementAction(
  id: unknown,
  input: unknown,
): Promise<ActionResult<{ movementId: string; status: 'completed' }>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsedId = movementIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid movement ID');
  }

  const parsed = completeMovementRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid completion request');
  }

  return runMovement(
    'Failed to complete movement',
    async () => {
      await completeMovement({ movementId: parsedId.data, ...parsed.data });
      return { movementId: parsedId.data, status: 'completed' };
    },
    false,
    ['/plant-status'],
  );
}

export async function cancelTripAction(
  id: unknown,
): Promise<ActionResult<{ tripId: string }>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsedId = tripIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid trip ID');
  }

  return runMovement('Failed to cancel trip', async () => {
    await cancelTrip({ tripId: parsedId.data });
    return { tripId: parsedId.data };
  });
}

export async function cancelMovementAction(
  id: unknown,
  input: unknown,
): Promise<ActionResult<{ movementId: string; status: 'cancelled' }>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsedId = movementIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid movement ID');
  }

  const parsed = cancelMovementRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid cancellation request');
  }

  return runMovement(
    'Failed to cancel movement',
    async () => {
      await cancelMovement({ movementId: parsedId.data, ...parsed.data });
      return { movementId: parsedId.data, status: 'cancelled' };
    },
    false,
    ['/plant-status'],
  );
}

export async function getCloseAllMovementsPreviewAction(): Promise<
  ActionResult<Awaited<ReturnType<typeof getCloseAllMovementsPreview>>>
> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  return runMovementQuery(
    'Failed to preview closing all movements',
    getCloseAllMovementsPreview,
  );
}

export async function closeAllActiveMovementsAction(
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof closeAllActiveMovements>>>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsed = closeAllActiveMovementsRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(
      parsed.error,
      'Invalid close-all-movements request',
    );
  }

  return runMovement(
    'Failed to close all movements',
    () => closeAllActiveMovements(parsed.data),
    false,
    ['/movements', '/plant-status'],
  );
}

export async function changeDispatchDestinationAction(
  id: unknown,
  input: unknown,
): Promise<
  ActionResult<{
    movementId: string;
    customerId: string;
    customerName: string;
    destination: string;
  }>
> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsedId = movementIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid movement ID');
  }

  const parsed = changeDispatchDestinationRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid destination change');
  }

  return runMovement(
    'Failed to change dispatch destination',
    () =>
      changeDispatchDestination({
        movementId: parsedId.data,
        customerId: parsed.data.customerId,
      }),
    false,
    ['/movements', '/messages', '/plant-status'],
  );
}

export async function restartTripAction(
  id: unknown,
): Promise<ActionResult<{ tripId: string }>> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsedId = tripIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid trip ID');
  }

  return runMovement('Failed to restart trip', async () => ({
    tripId: await restartTrip({ tripId: parsedId.data }),
  }));
}

export async function performManualDispatchAction(
  id: unknown,
  input: unknown,
): Promise<
  ActionResult<{
    movementId: string;
    action: 'arrived_customer' | 'returning';
    tripId: string | null;
  }>
> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsedId = movementIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid movement ID');
  }

  const parsed = manualDispatchActionRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid manual dispatch action');
  }

  return runMovement(
    'Failed to update manual dispatch',
    async () => {
      const tripId = await manualDispatchAction({
        movementId: parsedId.data,
        ...parsed.data,
      });
      return { movementId: parsedId.data, action: parsed.data.action, tripId };
    },
    false,
    ['/plant-status'],
  );
}

export async function switchDispatchTrackingModeAction(
  id: unknown,
  input: unknown,
): Promise<
  ActionResult<{ movementId: string; trackingMode: 'live' | 'manual' }>
> {
  if (!movementsFeatureAvailable) {
    return unavailableAction(movementsFeatureUnavailableResponse);
  }

  const parsedId = movementIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid movement ID');
  }

  const parsed = trackingModeRequestSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid tracking mode');
  }

  return runMovement(
    'Failed to switch tracking mode',
    async () => {
      await switchDispatchTrackingMode({
        movementId: parsedId.data,
        trackingMode: parsed.data.trackingMode,
      });
      return {
        movementId: parsedId.data,
        trackingMode: parsed.data.trackingMode,
      };
    },
    false,
    [],
  );
}
