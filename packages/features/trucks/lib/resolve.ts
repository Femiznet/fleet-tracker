import type { GeofenceZone, TruckCurrentLocation } from '@fleet/database/schema';
import type { NormalizedTrackerVehicle } from './normalize';
import { findMatchingGeofence, getDistanceMeters } from './geofence';
import { MOVEMENT_THRESHOLD_METERS } from './location-policy';
import { Truck } from '../schema';

export interface ResolvedPosition {
  input: NormalizedTrackerVehicle;
  existingTruck: Truck;
  resolvedLocation: string | null;
  resolvedLat: number | null;
  resolvedLon: number | null;
  hasLocationAnchor: boolean;
  distanceMoved: number;
  matchedGeofence: string | null;
  geofenceZoneId: string | null;
  resolutionMethod: 'geofence' | 'previous' | null;
  bucketKey: string | null; // Non-null ONLY when an external address lookup is needed
}

export function resolveTruckPositions(
  cleanVehicles: NormalizedTrackerVehicle[],
  existingTrucks: Truck[],
  allZones: GeofenceZone[],
  currentLocationByTruckId: Map<string, TruckCurrentLocation>,
): ResolvedPosition[] {
  const truckMap = new Map(
    existingTrucks.map((truck) => [truck.truckNum.toUpperCase(), truck]),
  );

  const results: ResolvedPosition[] = [];

  for (const input of cleanVehicles) {
    // 1. Ignore vehicles from the API that aren't registered in our database
    const existingTruck = truckMap.get(input.truckNum);
    if (!existingTruck) continue;

    // 2. Find the last trusted GPS point (Anchor) to measure movement distance
    const currentLoc = currentLocationByTruckId.get(existingTruck.id);
    const prevLat =
      currentLoc?.effectiveSource === 'gps'
        ? currentLoc.effectiveLat
        : existingTruck.gpsLocationLat;
    const prevLon =
      currentLoc?.effectiveSource === 'gps'
        ? currentLoc.effectiveLon
        : existingTruck.gpsLocationLon;
    const prevLocationName =
      currentLoc?.effectiveSource === 'gps'
        ? currentLoc.effectiveLocation
        : existingTruck.gpsCurrentLoc;

    const hasLocationAnchor = prevLat !== null && prevLon !== null;
    const distanceMoved = hasLocationAnchor
      ? getDistanceMeters(prevLat, prevLon, input.lat, input.lon)
      : Number.POSITIVE_INFINITY;

    // 3. Fast check: Is the truck inside a known geofence (like GASTECH PLANT)?
    const matchedGeofence = findMatchingGeofence(allZones, input.lat, input.lon);
    if (matchedGeofence) {
      const zoneRecord = allZones.find((z) => z.geofenceName === matchedGeofence);
      results.push({
        input,
        existingTruck,
        resolvedLocation: matchedGeofence,
        resolvedLat: input.lat,
        resolvedLon: input.lon,
        hasLocationAnchor,
        distanceMoved,
        matchedGeofence,
        geofenceZoneId: zoneRecord?.id ?? null,
        resolutionMethod: 'geofence',
        bucketKey: null,
      });
      continue;
    }

    // 4. Drift check: Did it barely move? Reuse previous location to save API calls
    if (
      distanceMoved < MOVEMENT_THRESHOLD_METERS &&
      prevLocationName !== null &&
      prevLocationName !== 'pending'
    ) {
      results.push({
        input,
        existingTruck,
        resolvedLocation: prevLocationName,
        resolvedLat: prevLat,
        resolvedLon: prevLon,
        hasLocationAnchor,
        distanceMoved,
        matchedGeofence: null,
        geofenceZoneId: null,
        resolutionMethod: 'previous',
        bucketKey: null,
      });
      continue;
    }

    // 5. Otherwise, mark it for external reverse-geocoding (grouped by ~110m grid bucket)
    const bucketKey = `${input.lat.toFixed(3)},${input.lon.toFixed(3)}`;
    results.push({
      input,
      existingTruck,
      resolvedLocation: null,
      resolvedLat: prevLat,
      resolvedLon: prevLon,
      hasLocationAnchor,
      distanceMoved,
      matchedGeofence: null,
      geofenceZoneId: null,
      resolutionMethod: null,
      bucketKey,
    });
  }

  return results;
}
