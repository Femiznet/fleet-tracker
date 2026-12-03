import { and, eq, or, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import type { DbTransaction } from '@fleet/database';
import {
  geofenceZones,
  movements,
  plantStatus,
  skids,
} from '@fleet/database/schema';
import type { SkidYardUpdate, UpdatePlantStatusInput } from './validator';
import { formatPlantStatusMessage } from './format-message';
import { getDailyDispatchSummary } from './queries';
import { getLivePlantFleetSnapshot } from './snapshot';

class SkidYardUpdateError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'SkidYardUpdateError';
  }
}

async function applySkidYardUpdate(
  update: SkidYardUpdate,
  tx: DbTransaction,
  allowCustomerOwned = false,
) {
  const [existing] = await tx
    .select()
    .from(skids)
    .where(eq(skids.id, update.id))
    .for('update');

  if (!existing || (existing.customerId !== null && !allowCustomerOwned)) {
    throw new SkidYardUpdateError(
      existing
        ? 'Plant status report updates only support company-owned skids'
        : 'This skid no longer exists',
      existing ? 400 : 404,
      existing ? 'COMPANY_SKID_REQUIRED' : 'SKID_NOT_FOUND',
    );
  }

  const [activeMovement] = await tx
    .select({ id: movements.id })
    .from(movements)
    .where(
      and(
        eq(movements.status, 'in_progress'),
        or(
          eq(movements.skidIdOut, update.id),
          eq(movements.skidIdIn, update.id),
        ),
      ),
    )
    .limit(1);

  const plantLocation = await tx
    .select({ id: geofenceZones.id })
    .from(geofenceZones)
    .where(
      and(
        eq(geofenceZones.type, 'plant'),
        sql`UPPER(TRIM(${geofenceZones.geofenceName})) = UPPER(TRIM(${existing.currentLoc}))`,
      ),
    )
    .limit(1);
  const isAtPlant = plantLocation.length > 0;
  const isLocationVerified =
    existing.locationVerificationStatus === 'in_plant' ||
    existing.locationVerificationStatus === null;

  if ((activeMovement && !isAtPlant) || existing.status === 'in_transit') {
    throw new SkidYardUpdateError(
      'A skid in an active movement outside the plant or in transit cannot be updated in Plant Status',
      409,
      'SKID_IN_ACTIVE_MOVEMENT',
    );
  }

  if (!isAtPlant || !isLocationVerified) {
    throw new SkidYardUpdateError(
      'Confirm the skid is in the plant before updating its plant status',
      409,
      'SKID_LOCATION_UNVERIFIED',
    );
  }

  const nextState = update.state ?? existing.state;
  const nextIsForWashing = update.isForWashing ?? existing.isForWashing;
  const isCurrentlyInMaintenance = existing.status === 'maintenance';
  const nextIsInMaintenance =
    update.isInMaintenance ?? isCurrentlyInMaintenance;

  if (existing.customerId !== null && nextIsForWashing) {
    throw new SkidYardUpdateError(
      'Customer-owned skids cannot be marked for Washing',
      400,
      'CUSTOMER_SKID_WASHING_UNSUPPORTED',
    );
  }

  if (
    nextIsForWashing &&
    (nextState === 'loading' || nextState === 'on_hold')
  ) {
    throw new SkidYardUpdateError(
      'A skid that is Loading or On hold cannot be set for Washing',
      400,
      'WASHING_STATE_CONFLICT',
    );
  }

  let nextStatus = existing.status;
  let maintenanceNote = existing.maintenanceNote;

  if (nextIsInMaintenance && !isCurrentlyInMaintenance) {
    nextStatus = 'maintenance';
    maintenanceNote = update.maintenanceNote?.trim() ?? '';
  } else if (!nextIsInMaintenance && isCurrentlyInMaintenance) {
    nextStatus = 'available';
    maintenanceNote = null;
  } else if (nextIsInMaintenance) {
    if (update.maintenanceNote !== undefined) {
      maintenanceNote = update.maintenanceNote?.trim() ?? '';
    }
  } else if (update.maintenanceNote !== undefined) {
    throw new SkidYardUpdateError(
      'A maintenance note can only be set while the skid is in Maintenance',
      400,
      'MAINTENANCE_NOTE_WITHOUT_MAINTENANCE',
    );
  }

  if (nextIsInMaintenance && !maintenanceNote?.trim()) {
    throw new SkidYardUpdateError(
      'A note is required while the skid is in Maintenance',
      400,
      'MAINTENANCE_NOTE_REQUIRED',
    );
  }

  let plantStatusPriority = existing.plantStatusPriority;
  const washingWasEnabled =
    update.isForWashing === true && !existing.isForWashing;
  const maintenanceWasEnabled =
    update.isInMaintenance === true && !isCurrentlyInMaintenance;

  if (washingWasEnabled && maintenanceWasEnabled) {
    if (!update.plantStatusPriority) {
      throw new SkidYardUpdateError(
        'Select the report section for a skid with both Washing and Maintenance enabled',
        400,
        'AMBIGUOUS_PLANT_STATUS_PRIORITY',
      );
    }
  }

  if (update.plantStatusPriority !== undefined) {
    if (
      (update.plantStatusPriority === 'washing' && !nextIsForWashing) ||
      (update.plantStatusPriority === 'maintenance' && !nextIsInMaintenance)
    ) {
      throw new SkidYardUpdateError(
        'The report section must match an active skid condition',
        400,
        'INVALID_PLANT_STATUS_PRIORITY',
      );
    }
    plantStatusPriority = update.plantStatusPriority;
  } else {
    if (washingWasEnabled) plantStatusPriority = 'washing';
    if (maintenanceWasEnabled) plantStatusPriority = 'maintenance';
  }

  if (!nextIsForWashing && plantStatusPriority === 'washing') {
    plantStatusPriority = nextIsInMaintenance ? 'maintenance' : null;
  } else if (!nextIsInMaintenance && plantStatusPriority === 'maintenance') {
    plantStatusPriority = nextIsForWashing ? 'washing' : null;
  } else if (nextIsForWashing && nextIsInMaintenance && !plantStatusPriority) {
    plantStatusPriority = 'maintenance';
  }

  const [updated] = await tx
    .update(skids)
    .set({
      state: nextState,
      isForWashing: nextIsForWashing,
      status: nextStatus,
      maintenanceNote,
      plantStatusPriority,
    })
    .where(eq(skids.id, update.id))
    .returning();

  return updated;
}

export async function batchUpdateSkidYardStates(
  updates: SkidYardUpdate[],
  tx?: DbTransaction,
): Promise<void> {
  if (updates.length === 0) return;
  const applyAll = (connection: DbTransaction) =>
    Promise.all(
      updates.map((update) => applySkidYardUpdate(update, connection)),
    );

  if (tx) {
    await applyAll(tx);
    return;
  }

  await db.transaction(applyAll);
}

export async function updateSkidYardStatus(update: SkidYardUpdate) {
  return db.transaction((tx) => applySkidYardUpdate(update, tx, true));
}

export async function updateCurrentPlantStatus(input: UpdatePlantStatusInput) {
  const updated = await db.transaction(async (tx) => {
    if (input.skidUpdates && input.skidUpdates.length > 0) {
      await batchUpdateSkidYardStates(input.skidUpdates, tx);
    }

    const [savedStatus] = await tx
      .insert(plantStatus)
      .values({
        id: 1,
        officersOnDuty: input.officersOnDuty,
        metrics: input.metrics,
        notes: input.notes ?? null,
      })
      .onConflictDoUpdate({
        target: plantStatus.id,
        set: {
          officersOnDuty: input.officersOnDuty,
          metrics: sql`(${plantStatus.metrics} - 'landingGearBox' - 'newChassisInPlant') || ${JSON.stringify(input.metrics)}::jsonb`,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    const fleetSnapshot = await getLivePlantFleetSnapshot(tx);
    return { plantStatus: savedStatus, fleetSnapshot };
  });

  const formattedMessage = formatPlantStatusMessage(
    updated.plantStatus.officersOnDuty,
    updated.plantStatus.metrics,
    updated.fleetSnapshot,
    updated.plantStatus.notes,
  );

  return {
    plantStatus: updated.plantStatus,
    fleetSnapshot: updated.fleetSnapshot,
    formattedMessage,
  };
}

export async function updatePlantStatusReport(input: UpdatePlantStatusInput) {
  const dailyDispatchSummary = await getDailyDispatchSummary();
  const updated = await updateCurrentPlantStatus(input);

  return {
    plantStatus: updated.plantStatus,
    fleetSnapshot: updated.fleetSnapshot,
    dailyDispatchSummary,
    formattedMessage: updated.formattedMessage,
  };
}
