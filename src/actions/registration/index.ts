'use server';

import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  actionError,
  invalidActionInput,
  failedAction,
  type ActionResult,
} from '@/actions/action-result';
import { db } from '@fleet/database';
import {
  driverRosterAssignments,
  drivers,
  motormates,
  trucks,
  waybillAssignments,
} from '@fleet/database/schema';
import { revalidatePath } from 'next/cache';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import {
  changeDriverRosterAssignment,
  AssignmentError,
} from '@/lib/cng-operations';

const nameSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    phone: z.string().trim().max(255).nullable().optional(),
  })
  .strict();

const updateResourceSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(255),
    phone: z.string().trim().max(255).nullable().optional(),
  })
  .strict();

const deleteResourceSchema = z.object({ id: z.string().uuid() }).strict();

const assignmentSchema = z
  .object({
    driverId: z.string().uuid(),
    truckId: z.string().uuid(),
    motormateId: z.string().uuid(),
  })
  .strict();

export type RegistrationResource = {
  id: string;
  name: string;
  phone: string | null;
};

export type TruckRegistrationResource = {
  id: string;
  truckNum: string;
  slugNum: string | null;
};

export type ActiveRosterAssignment = {
  id: string;
  driverId: string;
  truckId: string | null;
  motormateId: string | null;
  driverName: string;
  truckNum: string | null;
  motormateName: string | null;
};

export type RegistrationData = {
  drivers: RegistrationResource[];
  motormates: RegistrationResource[];
  trucks: TruckRegistrationResource[];
  assignments: ActiveRosterAssignment[];
};

function revalidateRegistration() {
  revalidatePath('/register');
  revalidatePath('/logistics');
}

export async function listRegistrationDataAction(): Promise<
  ActionResult<RegistrationData>
> {
  try {
    await requireAuthenticatedUser();

    const [driverRows, motormateRows, truckRows, assignmentRows] =
      await Promise.all([
        db
          .select({ id: drivers.id, name: drivers.name, phone: drivers.phone })
          .from(drivers)
          .orderBy(asc(drivers.name)),
        db
          .select({
            id: motormates.id,
            name: motormates.name,
            phone: motormates.phone,
          })
          .from(motormates)
          .orderBy(asc(motormates.name)),
        db
          .select({
            id: trucks.id,
            truckNum: trucks.truckNum,
            slugNum: trucks.slugNum,
          })
          .from(trucks)
          .orderBy(asc(trucks.truckNum)),
        db
          .select({
            id: driverRosterAssignments.id,
            driverId: driverRosterAssignments.driverId,
            truckId: driverRosterAssignments.truckId,
            motormateId: driverRosterAssignments.motormateId,
            driverName: drivers.name,
            truckNum: trucks.truckNum,
            motormateName: motormates.name,
          })
          .from(driverRosterAssignments)
          .innerJoin(drivers, eq(driverRosterAssignments.driverId, drivers.id))
          .leftJoin(trucks, eq(driverRosterAssignments.truckId, trucks.id))
          .leftJoin(
            motormates,
            eq(driverRosterAssignments.motormateId, motormates.id),
          )
          .where(isNull(driverRosterAssignments.endedAt))
          .orderBy(asc(drivers.name)),
      ]);

    return {
      success: true,
      data: {
        drivers: driverRows,
        motormates: motormateRows,
        trucks: truckRows,
        assignments: assignmentRows,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load registration data'),
    };
  }
}

export async function registerDriverAction(
  input: unknown,
): Promise<ActionResult<RegistrationResource>> {
  const parsed = nameSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid driver data');

  try {
    await requireAuthenticatedUser();
    const [record] = await db
      .insert(drivers)
      .values({
        name: parsed.data.name,
        phone: parsed.data.phone?.trim() || null,
      })
      .onConflictDoNothing()
      .returning({ id: drivers.id, name: drivers.name, phone: drivers.phone });

    if (!record)
      return failedAction('A driver with that name already exists.', 409);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to register driver'),
    };
  }
}

export async function registerMotormateAction(
  input: unknown,
): Promise<ActionResult<RegistrationResource>> {
  const parsed = nameSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid motormate data');

  try {
    await requireAuthenticatedUser();
    const [record] = await db
      .insert(motormates)
      .values({
        name: parsed.data.name,
        phone: parsed.data.phone?.trim() || null,
      })
      .onConflictDoNothing()
      .returning({
        id: motormates.id,
        name: motormates.name,
        phone: motormates.phone,
      });

    if (!record)
      return failedAction('A motormate with that name already exists.', 409);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to register motormate'),
    };
  }
}

export async function updateDriverAction(
  input: unknown,
): Promise<ActionResult<RegistrationResource>> {
  const parsed = updateResourceSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid driver data');

  try {
    await requireAuthenticatedUser();
    const [record] = await db
      .update(drivers)
      .set({ name: parsed.data.name, phone: parsed.data.phone?.trim() || null })
      .where(eq(drivers.id, parsed.data.id))
      .returning({ id: drivers.id, name: drivers.name, phone: drivers.phone });

    if (!record) return failedAction('Driver not found.', 404);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return failedAction(
        'A driver with that name or phone already exists.',
        409,
      );
    }
    return {
      success: false,
      error: actionError(error, 'Failed to update driver'),
    };
  }
}

export async function deleteDriverAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteResourceSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid driver');

  try {
    await requireAuthenticatedUser();

    const [rosterReference] = await db
      .select({ id: driverRosterAssignments.id })
      .from(driverRosterAssignments)
      .where(eq(driverRosterAssignments.driverId, parsed.data.id))
      .limit(1);
    if (rosterReference)
      return failedAction(
        'Remove this driver from all truck assignment history before deleting.',
        409,
      );

    const [waybillReference] = await db
      .select({ id: waybillAssignments.id })
      .from(waybillAssignments)
      .where(eq(waybillAssignments.driverId, parsed.data.id))
      .limit(1);
    if (waybillReference)
      return failedAction(
        'This driver has waybill history and cannot be deleted.',
        409,
      );

    const [record] = await db
      .delete(drivers)
      .where(eq(drivers.id, parsed.data.id))
      .returning({ id: drivers.id });

    if (!record) return failedAction('Driver not found.', 404);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to delete driver'),
    };
  }
}

export async function updateMotormateAction(
  input: unknown,
): Promise<ActionResult<RegistrationResource>> {
  const parsed = updateResourceSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid motormate data');

  try {
    await requireAuthenticatedUser();
    const [record] = await db
      .update(motormates)
      .set({ name: parsed.data.name, phone: parsed.data.phone?.trim() || null })
      .where(eq(motormates.id, parsed.data.id))
      .returning({
        id: motormates.id,
        name: motormates.name,
        phone: motormates.phone,
      });

    if (!record) return failedAction('Motormate not found.', 404);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return failedAction(
        'A motormate with that name or phone already exists.',
        409,
      );
    }
    return {
      success: false,
      error: actionError(error, 'Failed to update motormate'),
    };
  }
}

export async function deleteMotormateAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteResourceSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid motormate');

  try {
    await requireAuthenticatedUser();

    const [rosterReference] = await db
      .select({ id: driverRosterAssignments.id })
      .from(driverRosterAssignments)
      .where(eq(driverRosterAssignments.motormateId, parsed.data.id))
      .limit(1);
    if (rosterReference)
      return failedAction(
        'Remove this motormate from all truck assignment history before deleting.',
        409,
      );

    const [waybillReference] = await db
      .select({ id: waybillAssignments.id })
      .from(waybillAssignments)
      .where(eq(waybillAssignments.motormateId, parsed.data.id))
      .limit(1);
    if (waybillReference)
      return failedAction(
        'This motormate has waybill history and cannot be deleted.',
        409,
      );

    const [record] = await db
      .delete(motormates)
      .where(eq(motormates.id, parsed.data.id))
      .returning({ id: motormates.id });

    if (!record) return failedAction('Motormate not found.', 404);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to delete motormate'),
    };
  }
}

export async function assignRosterResourcesAction(
  input: unknown,
): Promise<ActionResult<ActiveRosterAssignment>> {
  const parsed = assignmentSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid roster assignment');

  try {
    await requireAuthenticatedUser();
    await changeDriverRosterAssignment({
      driver_id: parsed.data.driverId,
      truck_id: parsed.data.truckId,
      motormate_id: parsed.data.motormateId,
    });

    const [record] = await db
      .select({
        id: driverRosterAssignments.id,
        driverId: driverRosterAssignments.driverId,
        truckId: driverRosterAssignments.truckId,
        motormateId: driverRosterAssignments.motormateId,
        driverName: drivers.name,
        truckNum: trucks.truckNum,
        motormateName: motormates.name,
      })
      .from(driverRosterAssignments)
      .innerJoin(drivers, eq(driverRosterAssignments.driverId, drivers.id))
      .leftJoin(trucks, eq(driverRosterAssignments.truckId, trucks.id))
      .leftJoin(
        motormates,
        eq(driverRosterAssignments.motormateId, motormates.id),
      )
      .where(
        and(
          eq(driverRosterAssignments.driverId, parsed.data.driverId),
          isNull(driverRosterAssignments.endedAt),
        ),
      )
      .limit(1);

    if (!record)
      return failedAction('The roster assignment could not be loaded.', 500);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    if (error instanceof AssignmentError)
      return failedAction(error.message, 409, { code: error.code });
    return {
      success: false,
      error: actionError(error, 'Failed to assign roster resources'),
    };
  }
}

export async function unassignRosterResourcesAction(
  assignmentId: string,
): Promise<ActionResult<{ id: string }>> {
  const parsedId = z.string().uuid().safeParse(assignmentId);
  if (!parsedId.success) return failedAction('Invalid roster assignment.', 400);

  try {
    await requireAuthenticatedUser();
    const [record] = await db
      .update(driverRosterAssignments)
      .set({ endedAt: new Date() })
      .where(
        and(
          eq(driverRosterAssignments.id, parsedId.data),
          isNull(driverRosterAssignments.endedAt),
        ),
      )
      .returning({ id: driverRosterAssignments.id });

    if (!record)
      return failedAction('Active roster assignment not found.', 404);
    revalidateRegistration();
    return { success: true, data: record };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to unassign roster resources'),
    };
  }
}
