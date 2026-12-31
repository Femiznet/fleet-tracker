'use server';

import { revalidatePath } from 'next/cache';
import { sql } from 'drizzle-orm';
import type { PlantStatusPayload } from './format-status';
import { db } from '@packages/database';

export async function getPlantStatus(): Promise<PlantStatusPayload> {
  const result = await db.execute<{ status: PlantStatusPayload }>(
    sql`SELECT get_fleet_status_json() AS status`
  );

  return result.rows[0].status;
}

export async function updatePlantManualState(
  patch: Record<string, unknown>,
  updatedBy?: string
) {
  const result = await db.execute<{ data: Record<string, unknown> }>(
    sql`
      SELECT update_plant_manual_state(
        ${JSON.stringify(patch)}::jsonb,
        ${updatedBy ?? null}
      ) AS data
    `
  );

  revalidatePath('/plant-status');

  return result.rows[0].data;
}
