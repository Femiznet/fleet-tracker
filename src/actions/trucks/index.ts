'use server';

import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  sql,
} from 'drizzle-orm';
import {
  actionError,
  failedAction,
  invalidActionInput,
  type ActionResult,
} from '@/actions/action-result';
import { db } from '@fleet/database';
import {
  geofenceZones,
  movements,
  truckCurrentLocations,
  trucks,
  type Truck,
} from '@fleet/database/schema';
import { revalidatePath } from 'next/cache';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import { z } from 'zod';

const truckIdSchema = z.string().uuid();
const truckSearchSchema = z.string().trim().min(1).max(100);
const truckShortNumberUpdateSchema = z
  .object({
    id: truckIdSchema,
    slugNum: z.string().trim().max(100),
  })
  .strict();
const plantTruckStatusSchema = z
  .object({
    status: z.enum(['available', 'standby', 'maintenance']),
    maintenanceNote: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export type PlantStatusTruckOption = {
  id: string;
  truckNum: string;
  status: Truck['operationalState'];
  maintenanceNote: string | null;
};

export type TruckShortNumberOption = {
  id: string;
  truckNum: string;
  slugNum: string | null;
};

function databaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}

export async function listTrucksAction(): Promise<ActionResult<Truck[]>> {
  try {
    await requireAuthenticatedUser();
    const data = await db.select().from(trucks).orderBy(desc(trucks.truckNum));
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch trucks'),
    };
  }
}

export async function listTruckShortNumbersAction(): Promise<
  ActionResult<TruckShortNumberOption[]>
> {
  try {
    await requireAuthenticatedUser();
    const data = await db
      .select({
        id: trucks.id,
        truckNum: trucks.truckNum,
        slugNum: trucks.slugNum,
      })
      .from(trucks)
      .orderBy(asc(trucks.truckNum));
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch truck short numbers'),
    };
  }
}

export async function updateTruckShortNumberAction(
  input: unknown,
): Promise<ActionResult<TruckShortNumberOption>> {
  const parsed = truckShortNumberUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid truck short number');
  }

  try {
    await requireAuthenticatedUser();
    const [data] = await db
      .update(trucks)
      .set({ slugNum: parsed.data.slugNum || null })
      .where(eq(trucks.id, parsed.data.id))
      .returning({
        id: trucks.id,
        truckNum: trucks.truckNum,
        slugNum: trucks.slugNum,
      });

    if (!data) return failedAction('Truck not found', 404);

    revalidatePath('/register');
    revalidatePath('/tracking');
    return { success: true, data };
  } catch (error) {
    if (databaseErrorCode(error) === '23505') {
      return failedAction(
        'That short number is already assigned to another truck.',
        409,
        { code: 'TRUCK_SHORT_NUMBER_CONFLICT' },
      );
    }

    return {
      success: false,
      error: actionError(error, 'Failed to update truck short number'),
    };
  }
}

export async function listDispatchTrucksAction(): Promise<
  ActionResult<
    (Truck & {
      isAtPlant: boolean;
      geofenceType: 'plant' | 'customer' | 'service' | 'other' | null;
    })[]
  >
> {
  try {
    await requireAuthenticatedUser();
    const rows = await db
      .select({
        truck: trucks,
        effectiveLocation: truckCurrentLocations.effectiveLocation,
        geofenceType: geofenceZones.type,
        isAtPlant: sql<boolean>`COALESCE(${geofenceZones.type} = 'plant', false)`,
      })
      .from(trucks)
      .leftJoin(
        truckCurrentLocations,
        eq(truckCurrentLocations.truckId, trucks.id),
      )
      .leftJoin(
        geofenceZones,
        sql`UPPER(TRIM(COALESCE(${truckCurrentLocations.effectiveLocation}, ${trucks.currentLoc}))) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .leftJoin(
        movements,
        and(
          eq(movements.truckId, trucks.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(
        and(ne(trucks.operationalState, 'maintenance'), isNull(movements.id)),
      )
      .orderBy(desc(trucks.truckNum));

    return {
      success: true,
      data: rows.map((row) => ({
        ...row.truck,
        currentLoc: row.effectiveLocation ?? row.truck.currentLoc,
        status: row.truck.operationalState,
        isAtPlant: row.isAtPlant,
        geofenceType: row.geofenceType,
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch dispatch trucks'),
    };
  }
}

export async function listMaintenanceTrucksAction(): Promise<
  ActionResult<Truck[]>
> {
  try {
    await requireAuthenticatedUser();
    const rows = await db
      .select({ truck: trucks })
      .from(trucks)
      .leftJoin(
        movements,
        and(
          eq(movements.truckId, trucks.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(
        and(eq(trucks.operationalState, 'maintenance'), isNull(movements.id)),
      )
      .orderBy(desc(trucks.truckNum));

    return {
      success: true,
      data: rows.map((row) => ({
        ...row.truck,
        status: row.truck.operationalState,
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch maintenance trucks'),
    };
  }
}

export async function searchPlantStatusTrucksAction(
  query: unknown,
): Promise<ActionResult<PlantStatusTruckOption[]>> {
  const parsed = truckSearchSchema.safeParse(query);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid truck search');
  }

  try {
    await requireAuthenticatedUser();
    const data = await db
      .select({
        id: trucks.id,
        truckNum: trucks.truckNum,
        status: trucks.operationalState,
        maintenanceNote: trucks.maintenanceNote,
      })
      .from(trucks)
      .leftJoin(
        truckCurrentLocations,
        eq(truckCurrentLocations.truckId, trucks.id),
      )
      .innerJoin(
        geofenceZones,
        sql`UPPER(TRIM(COALESCE(${truckCurrentLocations.effectiveLocation}, ${trucks.currentLoc}))) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .leftJoin(
        movements,
        and(
          eq(movements.truckId, trucks.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(
        and(
          ilike(trucks.truckNum, `%${parsed.data}%`),
          eq(geofenceZones.type, 'plant'),
          sql`UPPER(TRIM(${geofenceZones.geofenceName})) = 'GASTECH PLANT'`,
          inArray(trucks.operationalState, [
            'available',
            'standby',
            'maintenance',
          ]),
          isNull(movements.id),
        ),
      )
      .orderBy(asc(trucks.truckNum))
      .limit(10);

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to search trucks'),
    };
  }
}

export async function updatePlantStatusTruckAction(
  id: unknown,
  input: unknown,
): Promise<ActionResult<PlantStatusTruckOption>> {
  const parsedId = truckIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid truck ID');
  }

  const parsed = plantTruckStatusSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid truck status update');
  }

  if (
    parsed.data.status === 'maintenance' &&
    !parsed.data.maintenanceNote?.trim()
  ) {
    return failedAction(
      'A note is required while the truck is in Maintenance',
      400,
      {
        code: 'MAINTENANCE_NOTE_REQUIRED',
        field: 'maintenanceNote',
      },
    );
  }

  try {
    await requireAuthenticatedUser();
    const data = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(trucks)
        .where(eq(trucks.id, parsedId.data))
        .for('update');

      if (!existing) {
        return null;
      }

      if (
        existing.status === 'in_transit' ||
        existing.status === 'at_customer'
      ) {
        throw Object.assign(
          new Error('Tracking-managed truck statuses cannot be changed here'),
          { status: 409, code: 'TRACKING_MANAGED_TRUCK_STATUS' },
        );
      }

      const [activeMovement] = await tx
        .select({ id: movements.id })
        .from(movements)
        .where(
          and(
            eq(movements.truckId, parsedId.data),
            eq(movements.status, 'in_progress'),
          ),
        )
        .limit(1);

      if (activeMovement) {
        throw Object.assign(
          new Error('A truck in an active movement cannot be updated here'),
          { status: 409, code: 'TRUCK_IN_ACTIVE_MOVEMENT' },
        );
      }

      const [updated] = await tx
        .update(trucks)
        .set({
          operationalState: parsed.data.status,
          maintenanceNote:
            parsed.data.status === 'maintenance'
              ? (parsed.data.maintenanceNote?.trim() ?? null)
              : null,
        })
        .where(eq(trucks.id, parsedId.data))
        .returning({
          id: trucks.id,
          truckNum: trucks.truckNum,
          status: trucks.operationalState,
          maintenanceNote: trucks.maintenanceNote,
        });

      return updated ?? null;
    });

    if (!data) {
      return failedAction('Truck not found', 404);
    }

    revalidatePath('/plant-status');
    revalidatePath('/movements/new');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to update truck status'),
    };
  }
}
