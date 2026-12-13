const GPS_LOCATION_MAX_AGE_MS = 5 * 60 * 1000;

export type BulkCloseMovementType =
  'dispatch' | 'pickup' | 'service' | 'others';

export type BulkCloseTrackingMode = 'live' | 'manual';
export type BulkCloseDecision = 'complete' | 'cancel';

export function getBulkCloseDecision(input: {
  type: BulkCloseMovementType;
  trackingMode: BulkCloseTrackingMode;
  gpsCurrentLocation: string | null;
  gpsLocationUpdatedAt: Date | null;
  manualPlantArrivalConfirmed: boolean;
  now?: Date;
}): BulkCloseDecision {
  if (input.type !== 'dispatch' && input.type !== 'pickup') return 'cancel';

  if (input.trackingMode === 'manual') {
    return input.manualPlantArrivalConfirmed ? 'complete' : 'cancel';
  }

  const locationAge =
    input.gpsLocationUpdatedAt && input.now
      ? input.now.getTime() - input.gpsLocationUpdatedAt.getTime()
      : input.gpsLocationUpdatedAt
        ? Date.now() - input.gpsLocationUpdatedAt.getTime()
        : Number.POSITIVE_INFINITY;
  const hasFreshGpsLocation =
    locationAge >= 0 && locationAge <= GPS_LOCATION_MAX_AGE_MS;
  const isAtPlant =
    input.gpsCurrentLocation?.trim().toUpperCase() === 'GASTECH PLANT';

  return hasFreshGpsLocation && isAtPlant ? 'complete' : 'cancel';
}
