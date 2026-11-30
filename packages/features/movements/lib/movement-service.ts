import { db } from '@fleet/database';
import { formatDbError } from '@fleet/database/errors';
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  lt,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  customers,
  movements,
  skids,
  trips,
  trucks,
} from '@fleet/database/schema';
import { alias } from 'drizzle-orm/pg-core';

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
    status: (typeof trucks.$inferSelect)['status'];
    currentLoc: string;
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

const outgoingSkids = alias(skids, 'outgoing_skids');
const incomingSkids = alias(skids, 'incoming_skids');
const activeProgressTrips = alias(trips, 'active_progress_trips');
const transitDestinationTrips = alias(trips, 'transit_destination_trips');
const inboundArrivedTrips = alias(trips, 'inbound_arrived_trips');
const outboundArrivedTrips = alias(trips, 'outbound_arrived_trips');

function movementProgressCondition(status: MovementProgressStatus): SQL {
  const hasInTransitTrip = sql`EXISTS (
    SELECT 1
    FROM ${activeProgressTrips}
    WHERE ${activeProgressTrips.movementId} = ${movements.id}
      AND ${activeProgressTrips.status} = 'in_transit'
  )`;
  const activeDestinationMatch = sql`EXISTS (
    SELECT 1
    FROM ${transitDestinationTrips}
    WHERE ${transitDestinationTrips.movementId} = ${movements.id}
      AND ${transitDestinationTrips.status} = 'in_transit'
      AND UPPER(TRIM(${transitDestinationTrips.destination})) = UPPER(TRIM(${trucks.currentLoc}))
  )`;
  const arrivedDestinationMatch = sql`(
    EXISTS (
      SELECT 1
      FROM ${inboundArrivedTrips}
      WHERE ${inboundArrivedTrips.movementId} = ${movements.id}
        AND ${inboundArrivedTrips.direction} = 'inbound'
        AND ${inboundArrivedTrips.status} = 'arrived'
        AND UPPER(TRIM(${inboundArrivedTrips.destination})) = UPPER(TRIM(${trucks.currentLoc}))
    )
    OR (
      NOT EXISTS (
        SELECT 1
        FROM ${inboundArrivedTrips}
        WHERE ${inboundArrivedTrips.movementId} = ${movements.id}
          AND ${inboundArrivedTrips.direction} = 'inbound'
          AND ${inboundArrivedTrips.status} = 'arrived'
      )
      AND EXISTS (
        SELECT 1
        FROM ${outboundArrivedTrips}
        WHERE ${outboundArrivedTrips.movementId} = ${movements.id}
          AND ${outboundArrivedTrips.direction} = 'outbound'
          AND ${outboundArrivedTrips.status} = 'arrived'
          AND UPPER(TRIM(${outboundArrivedTrips.destination})) = UPPER(TRIM(${trucks.currentLoc}))
      )
    )
  )`;
  const atPlant = sql`UPPER(TRIM(${trucks.currentLoc})) = 'GASTECH PLANT'`;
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
        truckStatus: trucks.status,
        truckCurrentLoc: trucks.currentLoc,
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
          status: row.truckStatus,
          currentLoc: row.truckCurrentLoc,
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

/** Create a return-to-plant movement from a truck's current location. */
export async function createPickup(input: CreatePickupInput): Promise<string> {
  try {
    const result = await db.execute<{ movement_id: string }>(sql`
      SELECT create_pickup(
        ${input.truckId}::uuid,
        ${input.customerId ?? null}::uuid,
        ${input.skidIdIn ?? null}::uuid,
        ${input.note ?? null}::text,
        ${input.forceOverride ?? false}::boolean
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
