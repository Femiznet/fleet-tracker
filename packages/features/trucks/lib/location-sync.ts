import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  geofenceZones,
  movements,
  truckCurrentLocations,
  type TruckCurrentLocation,
} from '@fleet/database/schema';
import { trucks } from "../schema";
import { learnGeofencePointsBatch } from './geofence';
import type { NormalizedTrackerVehicle } from './normalize';
import { resolveTruckPositions } from './resolve';
import {
  resolveBucketedAddresses,
  type ResolveTruckAddress,
} from './buckets';
import { persistTruckLocationBatch } from './persistTruckLocationBatch';

export async function processBatchTruckLocations(
  cleanVehicles: NormalizedTrackerVehicle[],
  resolveAddress: ResolveTruckAddress,
): Promise<void> {
  if (cleanVehicles.length === 0) return;

  const locationUpdatedAt = new Date();
  const truckNums = cleanVehicles.map((v) => v.truckNum);

  // 1. Fetch matching trucks and all geofences in parallel
  const [existingTrucks, allZones] = await Promise.all([
    db.select().from(trucks).where(inArray(trucks.truckNum, truckNums)),
    db.select().from(geofenceZones),
  ]);
  if (existingTrucks.length === 0) return;

  const truckIds = existingTrucks.map((t) => t.id);

  // 2. Fetch current effective locations and active movements in parallel
  const [currentLocations, activeMovementRows] = await Promise.all([
    db
      .select()
      .from(truckCurrentLocations)
      .where(inArray(truckCurrentLocations.truckId, truckIds)),
    db
      .select({
        id: movements.id,
        truckId: movements.truckId,
        trackingMode: movements.trackingMode,
      })
      .from(movements)
      .where(
        and(
          inArray(movements.truckId, truckIds),
          eq(movements.status, 'in_progress'),
        ),
      ),
  ]);

  const currentLocationByTruckId = new Map<string, TruckCurrentLocation>(
    currentLocations.map((loc) => [loc.truckId, loc]),
  );
  const activeMovementByTruckId = new Map(
    activeMovementRows.map((mov) => [mov.truckId, mov]),
  );

  // 3. Step 2 Helper: Check geofences and movement thresholds in memory
  const positions = resolveTruckPositions(
    cleanVehicles,
    existingTrucks,
    allZones,
    currentLocationByTruckId,
  );
  if (positions.length === 0) return;

  // 4. Step 3 Helper: Batch-fetch external street addresses only where needed
  const { finalizedPlan, newGeofenceObservations } =
    await resolveBucketedAddresses(
      positions,
      allZones,
      currentLocationByTruckId,
      resolveAddress,
    );

  // 5. Step 4 Helper: Save everything in 1 fast atomic transaction (no N+1 loops!)
  await persistTruckLocationBatch({
    finalizedPlan,
    existingTrucks,
    allZones,
    currentLocationByTruckId,
    activeMovementByTruckId,
    locationUpdatedAt,
  });

  // 6. Post-sync: Update self-learning geofences
  await learnGeofencePointsBatch(allZones, newGeofenceObservations);
}
