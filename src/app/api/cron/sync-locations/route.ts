import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api/api-errors';
import { cronAuthorizationError } from '@/lib/cron/cron-auth';
import { isCronJobEnabled } from '@/lib/cron/settings';
import { withCronAdvisoryLock } from '@/lib/cron/cron-lock';
import {
  processBatchTruckLocations,
  trucksFeatureAvailable,
  trucksFeatureUnavailableResponse,
} from '@/generated/trucks-feature';
import { getCleanAddress } from '@/lib/hcltracker/address';
import { getAllCleanVehicles } from '@packages/features/trucks/lib/hcltracker/vehicles';
import { normalizeTrackerVehicles } from '@packages/features/trucks/lib/normalize';


const LOCATION_BATCH_SIZE = 100;

export async function GET(request: Request) {
  // 1. Auth & Feature Gates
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

  // 2. Run Sync Inside Advisory Lock
  try {
    const run = await withCronAdvisoryLock('sync-locations', async () => {
      const rawVehicles = await getAllCleanVehicles();
      const cleanVehicles = normalizeTrackerVehicles(rawVehicles);

      for (
        let offset = 0;
        offset < cleanVehicles.length;
        offset += LOCATION_BATCH_SIZE
      ) {
        await processBatchTruckLocations(
          cleanVehicles.slice(offset, offset + LOCATION_BATCH_SIZE),
          getCleanAddress,
        );
      }

      return cleanVehicles.length;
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
