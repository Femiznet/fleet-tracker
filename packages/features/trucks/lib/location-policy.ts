export const MOVEMENT_THRESHOLD_METERS = 150;

export type TruckLocationSource = 'gps' | 'manual';
export type TruckZone = 'in_plant' | 'at_destination' | 'in_transit' | 'unknown';
export type OperationalTruckStatus =
  | 'available'
  | 'standby'
  | 'dispatched'
  | 'maintenance';
export type GeofenceType = 'plant' | 'customer' | 'service' | 'other';

export interface GeofenceSummary {
  geofenceName: string | null;
  type: GeofenceType;
}

function normalizeLocation(location: string | null): string | null {
  return location?.trim().toUpperCase() || null;
}

/**
 * 1. Checks if a new GPS coordinate represents a real move rather than GPS drift.
 */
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

/**
 * 2. Decides whether to trust the new GPS location or preserve a manual location override.
 */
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

/**
 * 3. Maps the resolved location name against known geofence types to determine physical Zone.
 */
export function resolveTruckZone(input: {
  currentLocation: string;
  geofences: readonly GeofenceSummary[];
}): TruckZone {
  const location = normalizeLocation(input.currentLocation);
  if (!location || location === 'PENDING' || location === 'UNABLE TO GEOCODE') return 'unknown';

  const geofence = input.geofences.find(
    (candidate) => normalizeLocation(candidate.geofenceName) === location,
  );

  if (geofence?.type === 'plant') return 'in_plant';
  if (geofence?.type === 'customer') return 'at_destination';

  // Anywhere outside a registered plant or customer geofence is considered in transit
  return 'in_transit';
}

/**
 * 4. Applies dispatch & readiness rules to determine Operational Status without overwriting locked states.
 */
export function resolveTruckOperationalStatus(input: {
  currentStatus: OperationalTruckStatus;
  zone: TruckZone;
  hasActiveMovement: boolean;
}): OperationalTruckStatus {
  // Rule 1: Maintenance is strictly locked — GPS updates never override it
  if (input.currentStatus === 'maintenance') {
    return 'maintenance';
  }

  // Rule 2: An active in-progress movement means the truck is dispatched
  if (input.hasActiveMovement) {
    return 'dispatched';
  }

  // Rule 3: Inside a plant, any truck not explicitly on standby becomes available
  if (input.zone === 'in_plant') {
    return input.currentStatus === 'standby' ? 'standby' : 'available';
  }

  // Rule 4: Outside the plant with no active movement — if it was dispatched, move it to standby
  if (input.currentStatus === 'dispatched') {
    return 'standby';
  }

  return input.currentStatus;
}
