'use server';

import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { actionError, type ActionResult } from '@/actions/action-result';
import { db } from '@fleet/database';
import {
  geofenceZones,
  movements,
  trucks,
  type Truck,
} from '@fleet/database/schema';

export async function listTrucksAction(): Promise<ActionResult<Truck[]>> {
  try {
    const data = await db.select().from(trucks).orderBy(desc(trucks.truckNum));
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch trucks'),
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
    const rows = await db
      .select({
        truck: trucks,
        geofenceType: geofenceZones.type,
        isAtPlant: sql<boolean>`COALESCE(${geofenceZones.type} = 'plant', false)`,
      })
      .from(trucks)
      .leftJoin(
        geofenceZones,
        sql`UPPER(TRIM(${trucks.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .leftJoin(
        movements,
        and(
          eq(movements.truckId, trucks.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(and(ne(trucks.status, 'maintenance'), isNull(movements.id)))
      .orderBy(desc(trucks.truckNum));

    return {
      success: true,
      data: rows.map((row) => ({
        ...row.truck,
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
      .where(and(eq(trucks.status, 'maintenance'), isNull(movements.id)))
      .orderBy(desc(trucks.truckNum));

    return { success: true, data: rows.map((row) => row.truck) };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch maintenance trucks'),
    };
  }
}
