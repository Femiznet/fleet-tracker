export const MOVEMENT_THRESHOLD_METERS = 150;

export type TruckLocationSource = 'gps' | 'manual';

function normalizeLocation(location: string | null): string | null {
  return location?.trim().toUpperCase() || null;
}

export function isConfirmedGpsLocationChange(input: {
  hasLocationAnchor: boolean;
  distanceMovedMeters: number;
  matchedGeofence: string | null;
  previousGpsLocation: string | null;
}): boolean {
  if (!input.hasLocationAnchor) return false;

  const geofenceChanged =
    input.matchedGeofence !== null &&
    normalizeLocation(input.matchedGeofence) !==
      normalizeLocation(input.previousGpsLocation);

  return (
    input.distanceMovedMeters >= MOVEMENT_THRESHOLD_METERS || geofenceChanged
  );
}

export function resolveCurrentLocation(input: {
  currentLocation: string;
  currentLocationSource: TruckLocationSource;
  gpsLocation: string | null;
  gpsLocationConfirmed: boolean;
}): { location: string; source: TruckLocationSource } {
  if (input.currentLocationSource === 'manual' && !input.gpsLocationConfirmed) {
    return {
      location: input.currentLocation,
      source: 'manual',
    };
  }

  if (input.gpsLocation === null) {
    return {
      location: input.currentLocation,
      source: input.currentLocationSource,
    };
  }

  return {
    location: input.gpsLocation,
    source: 'gps',
  };
}
