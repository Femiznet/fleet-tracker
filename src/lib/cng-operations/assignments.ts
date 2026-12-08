import 'server-only';

import { and, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, dbtx, type DbTransaction } from '@fleet/database';
import {
  driverRosterAssignments,
  drivers,
  motormates,
  movements,
  trucks,
  waybillAssignments,
  waybills,
  type DriverRosterAssignment,
  type WaybillAssignment,
} from '@fleet/database/schema';

const uuidSchema = z.string().uuid();

const rosterAssignmentSchema = z
  .object({
    driver_id: uuidSchema,
    truck_id: uuidSchema,
    motormate_id: uuidSchema,
  })
  .strict();

const waybillAssignmentSchema = z
  .object({
    waybill_id: uuidSchema,
    driver_id: uuidSchema,
    truck_id: uuidSchema,
    motormate_id: uuidSchema,
  })
  .strict();

export type ChangeDriverRosterAssignmentInput = z.input<
  typeof rosterAssignmentSchema
>;
export type AssignWaybillResourcesInput = z.input<
  typeof waybillAssignmentSchema
>;

export class AssignmentError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'DRIVER_NOT_FOUND'
      | 'TRUCK_NOT_FOUND'
      | 'MOTORMATE_NOT_FOUND'
      | 'WAYBILL_NOT_FOUND'
      | 'WAYBILL_NOT_AT_LOGISTICS'
      | 'TRUCK_UNAVAILABLE'
      | 'RESOURCE_ALREADY_ASSIGNED'
      | 'ROSTER_RESOURCE_ALREADY_ASSIGNED'
      | 'NO_ACTIVE_ASSIGNMENT'
      | 'TRIP_NOT_READY_TO_COMPLETE',
  ) {
    super(message);
    this.name = 'AssignmentError';
  }
}

type ParsedRosterAssignmentInput = z.output<typeof rosterAssignmentSchema>;
type ParsedWaybillAssignmentInput = z.output<typeof waybillAssignmentSchema>;

async function lockRosterResources(
  input: ParsedRosterAssignmentInput,
  tx: DbTransaction,
) {
  const conn = dbtx(tx);
  const [driver] = await conn
    .select({ id: drivers.id })
    .from(drivers)
    .where(eq(drivers.id, input.driver_id))
    .for('update');

  if (!driver) {
    throw new AssignmentError('Driver not found', 'DRIVER_NOT_FOUND');
  }

  const [truck] = await conn
    .select({ id: trucks.id })
    .from(trucks)
    .where(eq(trucks.id, input.truck_id))
    .for('update');

  if (!truck) {
    throw new AssignmentError('Truck not found', 'TRUCK_NOT_FOUND');
  }

  const [motormate] = await conn
    .select({ id: motormates.id })
    .from(motormates)
    .where(eq(motormates.id, input.motormate_id))
    .for('update');

  if (!motormate) {
    throw new AssignmentError('Motormate not found', 'MOTORMATE_NOT_FOUND');
  }
}

async function changeDriverRosterAssignmentInTransaction(
  input: ParsedRosterAssignmentInput,
  tx: DbTransaction,
): Promise<DriverRosterAssignment> {
  const conn = dbtx(tx);
  await lockRosterResources(input, tx);

  const [existing] = await conn
    .select()
    .from(driverRosterAssignments)
    .where(
      and(
        eq(driverRosterAssignments.driverId, input.driver_id),
        isNull(driverRosterAssignments.endedAt),
      ),
    )
    .for('update');

  if (
    existing?.truckId === input.truck_id &&
    existing.motormateId === input.motormate_id
  ) {
    return existing;
  }

  const [conflictingRosterAssignment] = await conn
    .select({ id: driverRosterAssignments.id })
    .from(driverRosterAssignments)
    .where(
      and(
        isNull(driverRosterAssignments.endedAt),
        ne(driverRosterAssignments.driverId, input.driver_id),
        or(
          eq(driverRosterAssignments.truckId, input.truck_id),
          eq(driverRosterAssignments.motormateId, input.motormate_id),
        ),
      ),
    )
    .for('update');

  if (conflictingRosterAssignment) {
    throw new AssignmentError(
      'Truck or motormate is already assigned to another driver in the roster',
      'ROSTER_RESOURCE_ALREADY_ASSIGNED',
    );
  }

  if (existing) {
    await conn
      .update(driverRosterAssignments)
      .set({ endedAt: sql`statement_timestamp()` })
      .where(eq(driverRosterAssignments.id, existing.id));
  }

  const [assignment] = await conn
    .insert(driverRosterAssignments)
    .values({
      driverId: input.driver_id,
      truckId: input.truck_id,
      motormateId: input.motormate_id,
    })
    .returning();

  if (!assignment) {
    throw new Error('Driver roster assignment was not created');
  }

  return assignment;
}

export async function changeDriverRosterAssignment(
  input: ChangeDriverRosterAssignmentInput,
  tx?: DbTransaction,
): Promise<DriverRosterAssignment> {
  const parsed = rosterAssignmentSchema.parse(input);

  if (tx) {
    return changeDriverRosterAssignmentInTransaction(parsed, tx);
  }

  return db.transaction((transaction) =>
    changeDriverRosterAssignmentInTransaction(parsed, transaction),
  );
}

async function assignWaybillResourcesInTransaction(
  input: ParsedWaybillAssignmentInput,
  tx: DbTransaction,
): Promise<WaybillAssignment> {
  const conn = dbtx(tx);
  const [waybill] = await conn
    .select({ id: waybills.id, status: waybills.status })
    .from(waybills)
    .where(eq(waybills.id, input.waybill_id))
    .for('update');

  if (!waybill) {
    throw new AssignmentError('Waybill not found', 'WAYBILL_NOT_FOUND');
  }

  if (waybill.status !== 'operations' && waybill.status !== 'logistics') {
    throw new AssignmentError(
      'Waybill is not at Logistics',
      'WAYBILL_NOT_AT_LOGISTICS',
    );
  }

  const [currentAssignment] = await conn
    .select()
    .from(waybillAssignments)
    .where(
      and(
        eq(waybillAssignments.waybillId, input.waybill_id),
        isNull(waybillAssignments.endedAt),
      ),
    )
    .for('update');

  if (
    currentAssignment?.driverId === input.driver_id &&
    currentAssignment.truckId === input.truck_id &&
    currentAssignment.motormateId === input.motormate_id
  ) {
    return currentAssignment;
  }

  const [driver] = await conn
    .select({ id: drivers.id })
    .from(drivers)
    .where(eq(drivers.id, input.driver_id))
    .for('update');

  if (!driver) {
    throw new AssignmentError('Driver not found', 'DRIVER_NOT_FOUND');
  }

  const [truck] = await conn
    .select({ id: trucks.id, status: trucks.status })
    .from(trucks)
    .where(eq(trucks.id, input.truck_id))
    .for('update');

  if (!truck) {
    throw new AssignmentError('Truck not found', 'TRUCK_NOT_FOUND');
  }

  if (truck.status === 'in_transit' || truck.status === 'maintenance') {
    throw new AssignmentError(
      'Truck is in transit or maintenance',
      'TRUCK_UNAVAILABLE',
    );
  }

  const [activeMovement] = await conn
    .select({ id: movements.id })
    .from(movements)
    .where(
      and(
        eq(movements.truckId, input.truck_id),
        eq(movements.status, 'in_progress'),
      ),
    )
    .limit(1);

  if (activeMovement) {
    throw new AssignmentError(
      'Truck already has an active movement',
      'TRUCK_UNAVAILABLE',
    );
  }

  const [motormate] = await conn
    .select({ id: motormates.id })
    .from(motormates)
    .where(eq(motormates.id, input.motormate_id))
    .for('update');

  if (!motormate) {
    throw new AssignmentError('Motormate not found', 'MOTORMATE_NOT_FOUND');
  }

  const [conflictingAssignment] = await conn
    .select({ id: waybillAssignments.id })
    .from(waybillAssignments)
    .where(
      and(
        isNull(waybillAssignments.endedAt),
        ne(waybillAssignments.waybillId, input.waybill_id),
        or(
          eq(waybillAssignments.driverId, input.driver_id),
          eq(waybillAssignments.truckId, input.truck_id),
          eq(waybillAssignments.motormateId, input.motormate_id),
        ),
      ),
    )
    .for('update');

  if (conflictingAssignment) {
    throw new AssignmentError(
      'Driver, truck, or motormate is already assigned to another active waybill',
      'RESOURCE_ALREADY_ASSIGNED',
    );
  }

  if (currentAssignment) {
    await conn
      .update(waybillAssignments)
      .set({
        endedAt: sql`statement_timestamp()`,
        endReason: 'reassigned',
      })
      .where(eq(waybillAssignments.id, currentAssignment.id));
  }

  const [assignment] = await conn
    .insert(waybillAssignments)
    .values({
      waybillId: input.waybill_id,
      driverId: input.driver_id,
      truckId: input.truck_id,
      motormateId: input.motormate_id,
    })
    .returning();

  if (!assignment) {
    throw new Error('Waybill assignment was not created');
  }

  return assignment;
}

export async function assignWaybillResources(
  input: AssignWaybillResourcesInput,
  tx?: DbTransaction,
): Promise<WaybillAssignment> {
  const parsed = waybillAssignmentSchema.parse(input);

  if (tx) {
    return assignWaybillResourcesInTransaction(parsed, tx);
  }

  return db.transaction((transaction) =>
    assignWaybillResourcesInTransaction(parsed, transaction),
  );
}

async function completeWaybillTripInTransaction(
  waybillId: string,
  tx: DbTransaction,
): Promise<WaybillAssignment> {
  const conn = dbtx(tx);
  const [waybill] = await conn
    .select({ id: waybills.id, status: waybills.status })
    .from(waybills)
    .where(eq(waybills.id, waybillId))
    .for('update');

  if (!waybill) {
    throw new AssignmentError('Waybill not found', 'WAYBILL_NOT_FOUND');
  }

  if (waybill.status !== 'delivery') {
    throw new AssignmentError(
      'Waybill must reach delivery before its trip can be completed',
      'TRIP_NOT_READY_TO_COMPLETE',
    );
  }

  const [activeAssignment] = await conn
    .select()
    .from(waybillAssignments)
    .where(
      and(
        eq(waybillAssignments.waybillId, waybillId),
        isNull(waybillAssignments.endedAt),
      ),
    )
    .for('update');

  if (activeAssignment) {
    const [completedAssignment] = await conn
      .update(waybillAssignments)
      .set({
        endedAt: sql`statement_timestamp()`,
        endReason: 'trip_completed',
      })
      .where(eq(waybillAssignments.id, activeAssignment.id))
      .returning();

    if (!completedAssignment) {
      throw new Error('Waybill assignment was not completed');
    }

    return completedAssignment;
  }

  const [previouslyCompletedAssignment] = await conn
    .select()
    .from(waybillAssignments)
    .where(eq(waybillAssignments.waybillId, waybillId))
    .orderBy(desc(waybillAssignments.assignedAt), desc(waybillAssignments.id))
    .limit(1);

  if (previouslyCompletedAssignment?.endReason === 'trip_completed') {
    return previouslyCompletedAssignment;
  }

  throw new AssignmentError(
    'Waybill has no active assignment to complete',
    'NO_ACTIVE_ASSIGNMENT',
  );
}

export async function completeWaybillTrip(
  waybillId: string,
  tx?: DbTransaction,
): Promise<WaybillAssignment> {
  const parsedId = uuidSchema.parse(waybillId);

  if (tx) {
    return completeWaybillTripInTransaction(parsedId, tx);
  }

  return db.transaction((transaction) =>
    completeWaybillTripInTransaction(parsedId, transaction),
  );
}
