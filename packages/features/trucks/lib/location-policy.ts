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
  activeTrackingMode?: 'live' | 'manual';
}): { location: string; source: TruckLocationSource } {
  if (
    input.currentLocationSource === 'manual' &&
    (input.activeTrackingMode !== 'live' ||
      !input.gpsLocationConfirmed ||
      input.gpsLocation === null)
  ) {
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

export type OperationalTruckStatus =
  'available' | 'in_transit' | 'standby' | 'at_customer' | 'maintenance';

export function resolveIdleTruckStatus(input: {
  currentStatus: OperationalTruckStatus;
  currentLocation: string;
  hasActiveMovement?: boolean;
  geofences: readonly {
    geofenceName: string | null;
    type: 'plant' | 'customer' | 'service' | 'other';
  }[];
}): OperationalTruckStatus {
  if (input.hasActiveMovement) {
    return 'in_transit';
  }

  const location = normalizeLocation(input.currentLocation);
  const geofence = input.geofences.find(
    (candidate) => normalizeLocation(candidate.geofenceName) === location,
  );

  if (!geofence) return 'in_transit';

  if (geofence?.type === 'customer') return 'at_customer';

  if (
    geofence.type === 'plant' &&
    input.currentStatus !== 'maintenance' &&
    input.currentStatus !== 'standby'
  ) {
    return 'available';
  }

  return input.currentStatus;
}
