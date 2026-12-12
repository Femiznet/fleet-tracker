// app/api/cron/sync-locations/route.ts
import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api/api-errors';
import { cronAuthorizationError } from '@/lib/cron/cron-auth';
import { isCronJobEnabled } from '@/lib/cron/settings';
import {
  processBatchTruckLocations,
  trucksFeatureAvailable,
  trucksFeatureUnavailableResponse,
} from '@/generated/trucks-feature';
import { getCleanAddress } from '@/lib/hcltracker/address';
import { getCleanVehicles, type CleanVehicle } from '@/lib/hcltracker/vehicles';
import { withCronAdvisoryLock } from '@/lib/cron/cron-lock';

const VEHICLE_PAGE_SIZE = 100;
const LOCATION_BATCH_SIZE = 100;

async function getAllCleanVehicles() {
  const vehicles: CleanVehicle[] = [];
  let page = 1;

  while (true) {
    const pageVehicles = await getCleanVehicles(
      String(page),
      String(VEHICLE_PAGE_SIZE),
    );
    vehicles.push(...pageVehicles);

    if (pageVehicles.length < VEHICLE_PAGE_SIZE) {
      return vehicles;
    }

    page += 1;
  }
}

export async function GET(request: Request) {
  const authorizationError = cronAuthorizationError(request);
  if (authorizationError) return authorizationError;

  try {
    if (!(await isCronJobEnabled('sync-locations'))) {
      return NextResponse.json({ ok: true, skipped: true, reason: 'disabled' });
    }
  } catch (error) {
    return apiErrorResponse(error, 'Could not read location sync settings');
  }

  if (!trucksFeatureAvailable) {
    return NextResponse.json(trucksFeatureUnavailableResponse, {
      status: 503,
    });
  }

  try {
    const run = await withCronAdvisoryLock('sync-locations', async () => {
      const newTrucks = await getAllCleanVehicles();

      const data = newTrucks
        .filter(
          (truck): truck is typeof truck & { lat: number; lon: number } =>
            truck.lat !== null &&
            truck.lon !== null &&
            Number.isFinite(truck.lat) &&
            Number.isFinite(truck.lon),
        )
        .map((truck) => ({
          truckNum: truck.plateNumber.trim(),
          newLat: truck.lat,
          newLon: truck.lon,
          speed: parseInt(String(truck.speed), 10) || 0,
        }));

      for (
        let offset = 0;
        offset < data.length;
        offset += LOCATION_BATCH_SIZE
      ) {
        await processBatchTruckLocations(
          data.slice(offset, offset + LOCATION_BATCH_SIZE),
          getCleanAddress,
        );
      }

      return data.length;
    });
    if (!run.acquired) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: 'already-running',
      });
    }
    return NextResponse.json({ processed: run.value });
  } catch (error) {
    return apiErrorResponse(error, 'Sync locations cron failed');
  }
}
