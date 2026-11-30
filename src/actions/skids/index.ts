'use server';

import { and, asc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import {
  actionError,
  invalidActionInput,
  type ActionResult,
} from '@/actions/action-result';
import { db } from '@fleet/database';
import {
  geofenceZones,
  movements,
  skids,
  trips,
  type Skid,
} from '@fleet/database/schema';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';

const activeSkidMovements = alias(movements, 'active_skid_movements');
const inboundTrips = alias(trips, 'returnable_skid_inbound_trips');
const plantSkidSearchSchema = z.string().trim().min(1).max(100);

export type PlantStatusSkidOption = {
  id: string;
  skidNum: string;
  status: Skid['status'];
  state: Skid['state'];
  isForWashing: boolean;
  isNew: boolean;
  maintenanceNote: string | null;
  plantStatusPriority: Skid['plantStatusPriority'];
};

export async function listSkidsAction(): Promise<ActionResult<Skid[]>> {
  try {
    const data = await db.select().from(skids).orderBy(asc(skids.skidNum));
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch skids'),
    };
  }
}

export async function listDispatchSkidsAction(): Promise<
  ActionResult<{ id: string; skidNum: string }[]>
> {
  try {
    const rows = await db
      .select({ id: skids.id, skidNum: skids.skidNum })
      .from(skids)
      .innerJoin(
        geofenceZones,
        sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .where(
        and(
          ne(skids.status, 'maintenance'),
          ne(skids.status, 'in_transit'),
          eq(skids.state, 'loaded'),
          isNull(skids.customerId),
          eq(geofenceZones.type, 'plant'),
        ),
      )
      .orderBy(asc(skids.skidNum));

    return { success: true, data: rows };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch dispatch skids'),
    };
  }
}

export async function searchPlantStatusSkidsAction(
  query: unknown,
): Promise<ActionResult<PlantStatusSkidOption[]>> {
  const parsed = plantSkidSearchSchema.safeParse(query);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid skid search');
  }

  try {
    const data = await db
      .select({
        id: skids.id,
        skidNum: skids.skidNum,
        status: skids.status,
        state: skids.state,
        isForWashing: skids.isForWashing,
        isNew: skids.isNew,
        maintenanceNote: skids.maintenanceNote,
        plantStatusPriority: skids.plantStatusPriority,
      })
      .from(skids)
      .leftJoin(
        geofenceZones,
        sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName})) AND ${geofenceZones.type} = 'plant'`,
      )
      .where(
        and(
          isNull(skids.customerId),
          ilike(skids.skidNum, `%${parsed.data}%`),
          or(
            eq(skids.status, 'maintenance'),
            and(eq(skids.status, 'available'), eq(geofenceZones.type, 'plant')),
          ),
        ),
      )
      .orderBy(asc(skids.skidNum))
      .limit(10);

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to search company skids'),
    };
  }
}

export async function listMaintenanceSkidsAction(): Promise<
  ActionResult<Skid[]>
> {
  try {
    const rows = await db
      .select({ skid: skids })
      .from(skids)
      .leftJoin(
        movements,
        and(
          eq(movements.skidIdOut, skids.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(
        and(
          eq(skids.status, 'maintenance'),
          isNull(skids.customerId),
          isNull(movements.id),
        ),
      )
      .orderBy(asc(skids.skidNum));

    return { success: true, data: rows.map((row) => row.skid) };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch maintenance skids'),
    };
  }
}

export async function listReturnableSkidsAction(
  movementId: unknown,
): Promise<ActionResult<{ id: string; skidNum: string }[]>> {
  const parsedId = z.string().uuid().safeParse(movementId);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid movement ID');
  }

  try {
    const data = await db
      .select({ id: skids.id, skidNum: skids.skidNum })
      .from(movements)
      .innerJoin(
        inboundTrips,
        and(
          eq(inboundTrips.movementId, movements.id),
          eq(inboundTrips.direction, 'inbound'),
        ),
      )
      .innerJoin(
        skids,
        or(
          and(
            eq(skids.status, 'at_customer'),
            sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${inboundTrips.origin}))`,
          ),
          and(
            eq(movements.type, 'dispatch'),
            eq(skids.id, movements.skidIdOut),
            eq(skids.status, 'in_transit'),
            sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${inboundTrips.origin}))`,
          ),
          and(
            eq(movements.type, 'pickup'),
            eq(skids.id, movements.skidIdIn),
            eq(skids.status, 'in_transit'),
          ),
        ),
      )
      .leftJoin(
        activeSkidMovements,
        and(
          eq(activeSkidMovements.status, 'in_progress'),
          ne(activeSkidMovements.id, movements.id),
          eq(activeSkidMovements.skidIdIn, skids.id),
        ),
      )
      .where(
        and(
          eq(movements.id, parsedId.data),
          eq(movements.status, 'in_progress'),
          inArray(movements.type, ['dispatch', 'pickup']),
          isNull(activeSkidMovements.id),
        ),
      )
      .orderBy(asc(skids.skidNum));

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch returnable skids'),
    };
  }
}
