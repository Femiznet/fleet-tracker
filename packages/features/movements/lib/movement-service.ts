import { db, type DbTransaction } from '@fleet/database';
import { formatDbError } from '@fleet/database/errors';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  customers,
  geofenceZones,
  movements,
  skids,
  truckCurrentLocations,
  trips,
  trucks,
} from '@fleet/database/schema';
import { alias } from 'drizzle-orm/pg-core';
import { getBulkCloseDecision } from './bulk-close-policy';
import { getDispatchDestinationChangePolicy } from './destination-change-policy';

export type DispatchTrackingMode = 'live' | 'manual';

export interface CreateDispatchInput {
  truckId: string;
  customerId: string;
  skidIdOut: string;
  note?: string | null;
  trackingMode?: DispatchTrackingMode;
}

export interface CreateServiceOrOthersInput {
  type: 'service' | 'others';
  truckId: string;
  customerId: string;
  skidIdOut?: string | null;
  note: string;
  trackingMode?: DispatchTrackingMode;
}

export type ManualDispatchAction = 'arrived_customer' | 'returning';

export interface CreatePickupInput {
  truckId: string;
  customerId?: string | null;
  skidIdIn?: string | null;
  note?: string | null;
  forceOverride?: boolean;
  returningFromGeofenceId?: string | null;
}

export type skidInState = 'empty' | 'loaded';

export interface CompleteMovementInput {
  movementId: string;
  skidIdIn?: string | null;
  note?: string | null;
  skidInState: skidInState;
}

export interface CancelTripInput {
  tripId: string;
}

export interface CancelMovementInput {
  movementId: string;
  reason: string;
}

export interface ChangeDispatchDestinationInput {
  movementId: string;
  customerId: string;
}

export interface RestartTripInput {
  tripId: string;
}

export interface MovementListFilters {
  limit: number;
  offset: number;
  search?: string;
  type?: (typeof movements.$inferSelect)['type'];
}

export type MovementProgressStatus =
  'in_transit' | 'at_destination' | 'at_plant' | 'other';

export interface ActiveMovementListFilters extends MovementListFilters {
  trackingMode?: DispatchTrackingMode;
  progressStatus?: MovementProgressStatus;
  movementId?: string;
}

export interface MovementHistoryListFilters extends MovementListFilters {
  truckId?: string;
  status?: 'completed' | 'cancelled';
  from?: Date;
  toExclusive?: Date;
}

export interface MovementTripSummary {
  id: string;
  direction: (typeof trips.$inferSelect)['direction'];
  status: (typeof trips.$inferSelect)['status'];
  origin: string;
  destination: string;
  arrived: boolean;
  arrivedAt: Date | null;
}

export interface MovementListItem {
  id: string;
  type: (typeof movements.$inferSelect)['type'];
  status: (typeof movements.$inferSelect)['status'];
  trackingMode: DispatchTrackingMode;
  startedAt: Date;
  closedAt: Date | null;
  note: string | null;
  completionNote: string | null;
  cancellationReason: string | null;
  truck: {
    id: string;
    truckNum: string;
    currentLoc: string;
    locationSource: 'gps' | 'manual';
    locationUpdatedAt: Date | null;
  };
  customer: { id: string; name: string } | null;
  skidOut: { id: string; skidNum: string } | null;
  skidIn: { id: string; skidNum: string } | null;
  skidInState: (typeof movements.$inferSelect)['skidInState'];
  trips: MovementTripSummary[];
}

export interface MovementListPage {
  items: MovementListItem[];
  nextOffset: number | null;
}

export interface CloseAllMovementsPreviewItem {
  movementId: string;
  truckNum: string;
  type: (typeof movements.$inferSelect)['type'];
  trackingMode: DispatchTrackingMode;
  currentLocation: string;
  gpsCurrentLocation: string | null;
  gpsLocationUpdatedAt: string | null;
  incomingSkidId: string | null;
  incomingSkidNum: string | null;
  suggestedAction: 'complete' | 'cancel';
}

export interface CloseAllMovementsPreview {
  items: CloseAllMovementsPreviewItem[];
  generatedAt: string;
}

export interface CloseAllActiveMovementsInput {
  message: string;
  expectedMovementIds: string[];
  manualPlantConfirmationIds: string[];
  returnedSkidStates: { movementId: string; state: skidInState }[];
}

export interface CloseAllMovementsOutcome {
  movementId: string;
  truckNum: string;
  status: 'completed' | 'cancelled' | 'failed';
  detail: string | null;
}

export interface CloseAllMovementsResult {
  outcomes: CloseAllMovementsOutcome[];
  gpsLocationRefreshPendingCount: number;
}

const outgoingSkids = alias(skids, 'outgoing_skids');
const incomingSkids = alias(skids, 'incoming_skids');

function movementActionError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { status, code });
}

export async function changeDispatchDestinationInTransaction(
  tx: DbTransaction,
  input: ChangeDispatchDestinationInput,
) {
  const [movement] = await tx
    .select({
      id: movements.id,
      type: movements.type,
      status: movements.status,
    })
    .from(movements)
    .where(eq(movements.id, input.movementId))
    .for('update');

  if (!movement) {
    throw movementActionError(
      'Dispatch movement not found',
      404,
      'MOVEMENT_NOT_FOUND',
    );
  }
  const [outboundTrip] = await tx
    .select({ id: trips.id, status: trips.status })
    .from(trips)
    .where(
      and(
        eq(trips.movementId, input.movementId),
        eq(trips.direction, 'outbound'),
        eq(trips.status, 'in_transit'),
      ),
    )
    .for('update');

  const policy = getDispatchDestinationChangePolicy(
    movement.type,
    movement.status,
    outboundTrip?.status,
  );
  if (!policy.allowed && policy.reason === 'dispatch_not_active') {
    throw movementActionError(
      'Only active dispatches can change destination',
      409,
      'DISPATCH_NOT_ACTIVE',
    );
  }
  if (!policy.allowed) {
    throw movementActionError(
      'The dispatch is no longer in transit to a customer',
      409,
      'OUTBOUND_TRIP_NOT_IN_TRANSIT',
    );
  }

  const [customer] = await tx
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
        eq(customers.id, input.customerId),
        eq(customers.isActive, true),
        eq(geofenceZones.type, 'customer'),
        isNotNull(geofenceZones.geofenceName),
        sql`TRIM(${geofenceZones.geofenceName}) <> ''`,
      ),
    )
    .limit(1);

  if (!customer?.geofenceName?.trim()) {
    throw movementActionError(
      'Choose an active customer geofence',
      400,
      'INVALID_DESTINATION_CUSTOMER',
    );
  }

  const destination = customer.geofenceName.trim();
  await tx
    .update(movements)
    .set({ customerId: customer.id })
    .where(eq(movements.id, input.movementId));
  await tx
    .update(trips)
    .set({ destination })
    .where(eq(trips.id, outboundTrip.id));

  return {
    movementId: input.movementId,
    customerId: customer.id,
    customerName: customer.name,
    destination,
  };
}

export async function changeDispatchDestination(
  input: ChangeDispatchDestinationInput,
): Promise<Awaited<ReturnType<typeof changeDispatchDestinationInTransaction>>> {
  try {
    return await db.transaction((tx) =>
      changeDispatchDestinationInTransaction(tx, input),
    );
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      typeof error.status === 'number'
    ) {
      throw error;
    }
    throw formatDbError(error);
  }
}

function movementProgressCondition(status: MovementProgressStatus): SQL {
  const truckEffectiveLocation = sql<string>`
    COALESCE(${truckCurrentLocations.effectiveLocation}, ${trucks.currentLoc})
  `;
  const hasInTransitTrip = sql`EXISTS (
    SELECT 1
    FROM ${trips}
    WHERE ${trips.movementId} = ${movements.id}
      AND ${trips.status} = 'in_transit'
  )`;

  const activeDestinationMatch = sql`EXISTS (
    SELECT 1
    FROM ${trips}
    WHERE ${trips.movementId} = ${movements.id}
      AND ${trips.status} = 'in_transit'
      AND UPPER(TRIM(${trips.destination})) = UPPER(TRIM(${truckEffectiveLocation}))
  )`;

  const arrivedDestinationMatch = sql`(
    EXISTS (
      SELECT 1
      FROM ${trips}
      WHERE ${trips.movementId} = ${movements.id}
        AND ${trips.direction} = 'inbound'
        AND ${trips.status} = 'arrived'
        AND UPPER(TRIM(${trips.destination})) = UPPER(TRIM(${truckEffectiveLocation}))
    )
    OR (
      NOT EXISTS (
        SELECT 1
        FROM ${trips}
        WHERE ${trips.movementId} = ${movements.id}
          AND ${trips.direction} = 'inbound'
          AND ${trips.status} = 'arrived'
      )
      AND EXISTS (
        SELECT 1
        FROM ${trips}
        WHERE ${trips.movementId} = ${movements.id}
          AND ${trips.direction} = 'outbound'
          AND ${trips.status} = 'arrived'
          AND UPPER(TRIM(${trips.destination})) = UPPER(TRIM(${truckEffectiveLocation}))
      )
    )
  )`;

  const atPlant = sql`UPPER(TRIM(${truckEffectiveLocation})) = 'GASTECH PLANT'`;
  const atDestination = sql`(
    ${activeDestinationMatch}
    OR (NOT ${hasInTransitTrip} AND ${arrivedDestinationMatch})
  )`;
  const inTransit = sql`(
    ${hasInTransitTrip}
    AND NOT ${activeDestinationMatch}
    AND NOT ${atPlant}
  )`;

  switch (status) {
    case 'in_transit':
      return inTransit;
    case 'at_destination':
      return sql`(${atDestination} AND NOT ${atPlant})`;
    case 'at_plant':
      return atPlant;
    case 'other':
      return sql`(
        NOT ${atPlant}
        AND NOT ${atDestination}
        AND NOT ${inTransit}
      )`;
  }
}

function movementSearchCondition(search?: string): SQL | undefined {
  const term = search?.trim();
  if (!term) return undefined;

  return or(
    sql`position(lower(${term}) in lower(${trucks.truckNum})) > 0`,
    sql`position(lower(${term}) in lower(${customers.name})) > 0`,
  );
}

async function queryMovementPage(
  filters: MovementListFilters,
  conditions: SQL[],
  orderBy: SQL[],
): Promise<MovementListPage> {
  try {
    const rows = await db
      .select({
        id: movements.id,
        type: movements.type,
        status: movements.status,
        trackingMode: movements.trackingMode,
        startedAt: movements.createdAt,
        closedAt: movements.closedAt,
        note: movements.note,
        completionNote: movements.completionNote,
        cancellationReason: movements.cancellationReason,
        truckId: trucks.id,
        truckNum: trucks.truckNum,
        truckCurrentLoc: sql<string>`
          COALESCE(
            ${truckCurrentLocations.effectiveLocation},
            ${trucks.currentLoc}
          )
        `,
        truckLocationSource: sql<'gps' | 'manual'>`
          COALESCE(
            ${truckCurrentLocations.effectiveSource},
            ${trucks.currentLocSource}
          )
        `,
        truckLocationUpdatedAt: sql<Date | null>`
          COALESCE(
            ${truckCurrentLocations.effectiveAt},
            ${trucks.locationUpdatedAt}
          )
        `,
        customerId: customers.id,
        customerName: customers.name,
        skidOutId: outgoingSkids.id,
        skidOutNum: outgoingSkids.skidNum,
        skidInId: incomingSkids.id,
        skidInNum: incomingSkids.skidNum,
        skidInState: movements.skidInState,
      })
      .from(movements)
      .innerJoin(trucks, eq(movements.truckId, trucks.id))
      .leftJoin(
        truckCurrentLocations,
        eq(truckCurrentLocations.truckId, trucks.id),
      )
      .leftJoin(customers, eq(movements.customerId, customers.id))
      .leftJoin(outgoingSkids, eq(movements.skidIdOut, outgoingSkids.id))
      .leftJoin(incomingSkids, eq(movements.skidIdIn, incomingSkids.id))
      .where(and(...conditions))
      .orderBy(...orderBy)
      .limit(filters.limit + 1)
      .offset(filters.offset);

    const hasMore = rows.length > filters.limit;
    const pageRows = hasMore ? rows.slice(0, filters.limit) : rows;
    const movementIds = pageRows.map((row) => row.id);
    const tripRows = movementIds.length
      ? await db
          .select({
            id: trips.id,
            movementId: trips.movementId,
            direction: trips.direction,
            status: trips.status,
            origin: trips.origin,
            destination: trips.destination,
            arrived: trips.arrived,
            arrivedAt: trips.arrivedAt,
          })
          .from(trips)
          .where(inArray(trips.movementId, movementIds))
          .orderBy(
            sql`CASE ${trips.direction} WHEN 'outbound' THEN 0 ELSE 1 END`,
          )
      : [];

    const tripsByMovement = new Map<string, MovementTripSummary[]>();
    for (const trip of tripRows) {
      const movementTrips = tripsByMovement.get(trip.movementId) ?? [];
      movementTrips.push({
        id: trip.id,
        direction: trip.direction,
        status: trip.status,
        origin: trip.origin,
        destination: trip.destination,
        arrived: trip.arrived,
        arrivedAt: trip.arrivedAt,
      });
      tripsByMovement.set(trip.movementId, movementTrips);
    }

    return {
      items: pageRows.map((row) => ({
        id: row.id,
        type: row.type,
        status: row.status,
        trackingMode: row.trackingMode,
        startedAt: row.startedAt,
        closedAt: row.closedAt,
        note: row.note,
        completionNote: row.completionNote,
        cancellationReason: row.cancellationReason,
        truck: {
          id: row.truckId,
          truckNum: row.truckNum,
          currentLoc: row.truckCurrentLoc,
          locationSource: row.truckLocationSource,
          locationUpdatedAt: row.truckLocationUpdatedAt,
        },
        customer:
          row.customerId && row.customerName
            ? { id: row.customerId, name: row.customerName }
            : null,
        skidOut:
          row.skidOutId && row.skidOutNum
            ? { id: row.skidOutId, skidNum: row.skidOutNum }
            : null,
        skidIn:
          row.skidInId && row.skidInNum
            ? { id: row.skidInId, skidNum: row.skidInNum }
            : null,
        skidInState: row.skidInState,
        trips: tripsByMovement.get(row.id) ?? [],
      })),
      nextOffset: hasMore ? filters.offset + filters.limit : null,
    };
  } catch (error) {
    throw formatDbError(error);
  }
}

export function listActiveMovements(
  filters: ActiveMovementListFilters,
): Promise<MovementListPage> {
  const conditions: SQL[] = [eq(movements.status, 'in_progress')];
  const search = movementSearchCondition(filters.search);
  if (filters.movementId) {
    conditions.push(eq(movements.id, filters.movementId));
  }
  if (filters.type) conditions.push(eq(movements.type, filters.type));
  if (filters.trackingMode) {
    conditions.push(eq(movements.trackingMode, filters.trackingMode));
  }
  if (filters.progressStatus) {
    conditions.push(movementProgressCondition(filters.progressStatus));
  }
  if (search) conditions.push(search);

  return queryMovementPage(filters, conditions, [
    desc(movements.createdAt),
    desc(movements.id),
  ]);
}

async function getActiveMovementsForBulkClose() {
  const rows = await db
    .select({
      movementId: movements.id,
      truckId: movements.truckId,
      type: movements.type,
      trackingMode: movements.trackingMode,
      truckNum: trucks.truckNum,
      currentLocation: sql<string>`
        COALESCE(
          ${truckCurrentLocations.effectiveLocation},
          ${trucks.currentLoc}
        )
      `,
      gpsCurrentLocation: trucks.gpsCurrentLoc,
      gpsLocationUpdatedAt: trucks.locationUpdatedAt,
      incomingSkidId: movements.skidIdIn,
      incomingSkidNum: incomingSkids.skidNum,
    })
    .from(movements)
    .innerJoin(trucks, eq(movements.truckId, trucks.id))
    .leftJoin(
      truckCurrentLocations,
      eq(truckCurrentLocations.truckId, trucks.id),
    )
    .leftJoin(incomingSkids, eq(movements.skidIdIn, incomingSkids.id))
    .where(eq(movements.status, 'in_progress'))
    .orderBy(asc(trucks.truckNum), asc(movements.id));

  return rows;
}

export async function getCloseAllMovementsPreview(): Promise<CloseAllMovementsPreview> {
  try {
    const now = new Date();
    const rows = await getActiveMovementsForBulkClose();

    return {
      generatedAt: now.toISOString(),
      items: rows.map((row) => ({
        movementId: row.movementId,
        truckNum: row.truckNum,
        type: row.type,
        trackingMode: row.trackingMode,
        currentLocation: row.currentLocation,
        gpsCurrentLocation: row.gpsCurrentLocation,
        gpsLocationUpdatedAt: row.gpsLocationUpdatedAt?.toISOString() ?? null,
        incomingSkidId: row.incomingSkidId,
        incomingSkidNum: row.incomingSkidNum,
        suggestedAction: getBulkCloseDecision({
          type: row.type,
          trackingMode: row.trackingMode,
          gpsCurrentLocation: row.gpsCurrentLocation,
          gpsLocationUpdatedAt: row.gpsLocationUpdatedAt,
          manualPlantArrivalConfirmed: false,
          now,
        }),
      })),
    };
  } catch (error) {
    throw formatDbError(error);
  }
}

function getBulkCloseErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message.trim()
    ? error.message
    : fallback;
}

function isMovementActionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number'
  );
}

export async function closeAllActiveMovements(
  input: CloseAllActiveMovementsInput,
): Promise<CloseAllMovementsResult> {
  try {
    const rows = await getActiveMovementsForBulkClose();
    const currentIds = rows.map((row) => row.movementId).sort();
    const expectedIds = [...input.expectedMovementIds].sort();
    if (
      currentIds.length !== expectedIds.length ||
      currentIds.some((movementId, index) => movementId !== expectedIds[index])
    ) {
      throw movementActionError(
        'The active movements changed. Refresh the list and review them before closing.',
        409,
        'ACTIVE_MOVEMENTS_CHANGED',
      );
    }

    const rowsById = new Map(rows.map((row) => [row.movementId, row]));
    const manualPlantConfirmationIds = new Set(
      input.manualPlantConfirmationIds,
    );
    const returnedSkidStates = new Map(
      input.returnedSkidStates.map(({ movementId, state }) => [
        movementId,
        state,
      ]),
    );

    for (const movementId of manualPlantConfirmationIds) {
      const row = rowsById.get(movementId);
      if (!row || row.trackingMode !== 'manual') {
        throw movementActionError(
          'A manual plant-arrival confirmation does not match an active manual movement.',
          400,
          'INVALID_MANUAL_PLANT_CONFIRMATION',
        );
      }
    }

    for (const movementId of returnedSkidStates.keys()) {
      const row = rowsById.get(movementId);
      if (!row || !row.incomingSkidId) {
        throw movementActionError(
          'A returned skid state does not match an active movement with a returned skid.',
          400,
          'INVALID_RETURNED_SKID_STATE',
        );
      }
    }

    const now = new Date();
    const outcomes: CloseAllMovementsOutcome[] = [];

    for (const row of rows) {
      const decision = getBulkCloseDecision({
        type: row.type,
        trackingMode: row.trackingMode,
        gpsCurrentLocation: row.gpsCurrentLocation,
        gpsLocationUpdatedAt: row.gpsLocationUpdatedAt,
        manualPlantArrivalConfirmed: manualPlantConfirmationIds.has(
          row.movementId,
        ),
        now,
      });

      if (decision === 'complete' && row.incomingSkidId) {
        const skidInState = returnedSkidStates.get(row.movementId);
        if (!skidInState) {
          try {
            await cancelMovement({
              movementId: row.movementId,
              reason: input.message,
            });
            outcomes.push({
              movementId: row.movementId,
              truckNum: row.truckNum,
              status: 'cancelled',
              detail:
                'Cancelled because the returned skid state was not selected.',
            });
          } catch (error) {
            outcomes.push({
              movementId: row.movementId,
              truckNum: row.truckNum,
              status: 'failed',
              detail: getBulkCloseErrorMessage(
                error,
                'Could not cancel this movement.',
              ),
            });
          }
          continue;
        }
      }

      if (decision === 'complete') {
        try {
          await completeMovement({
            movementId: row.movementId,
            skidIdIn: row.incomingSkidId,
            note: input.message,
            skidInState: returnedSkidStates.get(row.movementId) ?? 'empty',
          });
          outcomes.push({
            movementId: row.movementId,
            truckNum: row.truckNum,
            status: 'completed',
            detail: null,
          });
          continue;
        } catch (completionError) {
          try {
            await cancelMovement({
              movementId: row.movementId,
              reason: input.message,
            });
            outcomes.push({
              movementId: row.movementId,
              truckNum: row.truckNum,
              status: 'cancelled',
              detail: `Could not finish; cancelled instead. ${getBulkCloseErrorMessage(
                completionError,
                'Completion checks failed.',
              )}`,
            });
            continue;
          } catch (cancellationError) {
            outcomes.push({
              movementId: row.movementId,
              truckNum: row.truckNum,
              status: 'failed',
              detail: `Could not finish or cancel. ${getBulkCloseErrorMessage(
                cancellationError,
                'Movement could not be closed.',
              )}`,
            });
            continue;
          }
        }
      }

      try {
        await cancelMovement({
          movementId: row.movementId,
          reason: input.message,
        });
        outcomes.push({
          movementId: row.movementId,
          truckNum: row.truckNum,
          status: 'cancelled',
          detail: null,
        });
      } catch (error) {
        outcomes.push({
          movementId: row.movementId,
          truckNum: row.truckNum,
          status: 'failed',
          detail: getBulkCloseErrorMessage(
            error,
            'Could not cancel this movement.',
          ),
        });
      }
    }

    const closedTruckIds = Array.from(
      new Set(
        rows
          .filter((row) =>
            outcomes.some(
              (outcome) =>
                outcome.movementId === row.movementId &&
                outcome.status !== 'failed',
            ),
          )
          .map((row) => row.truckId),
      ),
    );
    const remainingActiveTrucks = closedTruckIds.length
      ? await db
          .select({ truckId: movements.truckId })
          .from(movements)
          .where(
            and(
              inArray(movements.truckId, closedTruckIds),
              eq(movements.status, 'in_progress'),
            ),
          )
      : [];
    const activeTruckIds = new Set(
      remainingActiveTrucks.map((row) => row.truckId),
    );

    return {
      outcomes,
      gpsLocationRefreshPendingCount: closedTruckIds.filter(
        (truckId) => !activeTruckIds.has(truckId),
      ).length,
    };
  } catch (error) {
    if (isMovementActionError(error)) throw error;
    throw formatDbError(error);
  }
}

export function listMovementHistory(
  filters: MovementHistoryListFilters,
): Promise<MovementListPage> {
  const conditions: SQL[] = [
    inArray(movements.status, ['completed', 'cancelled']),
  ];
  const search = movementSearchCondition(filters.search);
  if (filters.truckId) conditions.push(eq(movements.truckId, filters.truckId));
  if (filters.type) conditions.push(eq(movements.type, filters.type));
  if (filters.status) conditions.push(eq(movements.status, filters.status));
  if (filters.from) conditions.push(gte(movements.closedAt, filters.from));
  if (filters.toExclusive) {
    conditions.push(lt(movements.closedAt, filters.toExclusive));
  }
  if (search) conditions.push(search);

  return queryMovementPage(filters, conditions, [
    sql`${movements.closedAt} DESC NULLS LAST`,
    desc(movements.id),
  ]);
}

/**
 * 1. Create a new full roundtrip dispatch (GASTECH PLANT -> Customer -> GASTECH PLANT)
 */
export async function createDispatch(
  input: CreateDispatchInput,
): Promise<string> {
  try {
    const result = await db.execute<{ movement_id: string }>(sql`
      SELECT create_dispatch(
        ${input.truckId}::uuid,
        ${input.customerId}::uuid,
        ${input.skidIdOut}::uuid,
        ${input.note ?? null}::text,
        ${input.trackingMode ?? 'live'}::tracking_mode
      ) AS movement_id
    `);

    const rows = Array.isArray(result) ? result : result.rows;
    const movementId = rows[0]?.movement_id;

    if (!movementId) {
      throw new Error('Failed to retrieve movement ID from database');
    }

    return movementId;
  } catch (error) {
    throw formatDbError(error);
  }
}

export async function createServiceOrOthers(
  input: CreateServiceOrOthersInput,
): Promise<string> {
  try {
    const result = await db.execute<{ movement_id: string }>(sql`
      SELECT create_service_or_others(
        ${input.type}::movement_type,
        ${input.truckId}::uuid,
        ${input.customerId}::uuid,
        ${input.skidIdOut ?? null}::uuid,
        ${input.note}::text,
        ${input.trackingMode ?? 'live'}::tracking_mode
      ) AS movement_id
    `);

    const rows = Array.isArray(result) ? result : result.rows;
    const movementId = rows[0]?.movement_id;

    if (!movementId) {
      throw new Error('Failed to retrieve movement ID from database');
    }

    return movementId;
  } catch (error) {
    throw formatDbError(error);
  }
}

export async function manualDispatchAction(input: {
  movementId: string;
  action: ManualDispatchAction;
}): Promise<string | null> {
  try {
    const result = await db.execute<{ trip_id: string | null }>(sql`
      SELECT manual_dispatch_action(
        ${input.movementId}::uuid,
        ${input.action}::text
      ) AS trip_id
    `);
    const rows = Array.isArray(result) ? result : result.rows;
    const tripId = rows[0]?.trip_id;
    if (tripId === undefined) {
      throw new Error('Failed to retrieve manual dispatch action result');
    }

    return tripId;
  } catch (error) {
    throw formatDbError(error);
  }
}

export async function switchDispatchTrackingMode(input: {
  movementId: string;
  trackingMode: DispatchTrackingMode;
}): Promise<void> {
  try {
    await db.execute(sql`
      SELECT switch_dispatch_tracking_mode(
        ${input.movementId}::uuid,
        ${input.trackingMode}::tracking_mode
      )
    `);
  } catch (error) {
    throw formatDbError(error);
  }
}

/** Create a return movement with an optional geofence origin override. */
export async function createPickup(input: CreatePickupInput): Promise<string> {
  try {
    const result = await db.execute<{ movement_id: string }>(sql`
      SELECT create_pickup(
        ${input.truckId}::uuid,
        ${input.customerId ?? null}::uuid,
        ${input.skidIdIn ?? null}::uuid,
        ${input.note ?? null}::text,
        ${input.forceOverride ?? false}::boolean,
        ${input.returningFromGeofenceId ?? null}::uuid
      ) AS movement_id
    `);

    const rows = Array.isArray(result) ? result : result.rows;
    const movementId = rows[0]?.movement_id;

    if (!movementId) {
      throw new Error('Failed to retrieve movement ID from database');
    }

    return movementId;
  } catch (error) {
    throw formatDbError(error);
  }
}

/**
 * 3. Complete an active 'dispatch' or 'pickup' movement
 */
export async function completeMovement(
  input: CompleteMovementInput,
): Promise<void> {
  try {
    await db.execute(sql`
      SELECT complete_dispatch(
        ${input.movementId}::uuid,
        ${input.skidIdIn ?? null}::uuid,
        ${input.note ?? null}::text,
        ${input.skidInState}
      )
    `);
  } catch (error) {
    throw formatDbError(error);
  }
}

/**
 * Cancel an in-progress trip and roll the truck/skid back to its saved origin.
 */
export async function cancelTrip(input: CancelTripInput): Promise<void> {
  try {
    await db.execute(sql`
      SELECT cancel_trip(${input.tripId}::uuid)
    `);
  } catch (error) {
    throw formatDbError(error);
  }
}

export async function cancelMovement(
  input: CancelMovementInput,
): Promise<void> {
  try {
    await db.execute(sql`
      SELECT cancel_movement(
        ${input.movementId}::uuid,
        ${input.reason}::text
      )
    `);
  } catch (error) {
    throw formatDbError(error);
  }
}

export async function restartTrip(input: RestartTripInput): Promise<string> {
  try {
    const result = await db.execute<{ trip_id: string }>(sql`
      SELECT restart_trip(${input.tripId}::uuid) AS trip_id
    `);

    const rows = Array.isArray(result) ? result : result.rows;
    const tripId = rows[0]?.trip_id;

    if (!tripId) {
      throw new Error('Failed to retrieve restarted trip ID from database');
    }

    return tripId;
  } catch (error) {
    throw formatDbError(error);
  }
}
