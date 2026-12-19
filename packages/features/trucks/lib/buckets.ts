import type { GeofenceZone, TruckCurrentLocation } from '@fleet/database/schema';
import type { ResolvedPosition } from './resolve';
import { isConfirmedGpsLocationChange } from './location-policy';

const ADDRESS_LOOKUP_CONCURRENCY = 3;

export type ResolveTruckAddress = (
  lat: number,
  lon: number,
) => Promise<string | null>;

export interface FinalizedLocationPlan extends ResolvedPosition {
  finalLocation: string | null;
  finalLat: number | null;
  finalLon: number | null;
  finalResolutionMethod: 'geofence' | 'previous' | 'address' | 'unknown';
  finalGeofenceZoneId: string | null;
  gpsLocationConfirmed: boolean;
}

export interface AddressResolutionOutput {
  finalizedPlan: FinalizedLocationPlan[];
  newGeofenceObservations: Array<{
    geofenceName: string;
    lat: number;
    lon: number;
  }>;
}

export async function resolveBucketedAddresses(
  positions: ResolvedPosition[],
  allZones: GeofenceZone[],
  currentLocationByTruckId: Map<string, TruckCurrentLocation>,
  resolveAddress: ResolveTruckAddress,
): Promise<AddressResolutionOutput> {
  // 1. Collect unique grid buckets that actually need an external address lookup
  const pendingBuckets = new Map<string, { lat: number; lon: number }>();
  for (const pos of positions) {
    if (pos.bucketKey && !pendingBuckets.has(pos.bucketKey)) {
      pendingBuckets.set(pos.bucketKey, {
        lat: pos.input.lat,
        lon: pos.input.lon,
      });
    }
  }

  // 2. Fetch addresses in small parallel chunks (max 3 at a time) so we don't hit rate limits
  const bucketEntries = Array.from(pendingBuckets.entries());
  const addressResults = new Map<string, string | null>();

  for (let i = 0; i < bucketEntries.length; i += ADDRESS_LOOKUP_CONCURRENCY) {
    const chunk = bucketEntries.slice(i, i + ADDRESS_LOOKUP_CONCURRENCY);
    await Promise.all(
      chunk.map(async ([key, coords]) => {
        const address = await resolveAddress(coords.lat, coords.lon);
        addressResults.set(key, address);
      }),
    );
  }

  // 3. Merge the fetched addresses back into the truck list
  const newGeofenceObservations: AddressResolutionOutput['newGeofenceObservations'] = [];
  const finalizedPlan: FinalizedLocationPlan[] = [];

  for (const pos of positions) {
    const currentLoc = currentLocationByTruckId.get(pos.existingTruck.id);
    const previousGpsLocation =
      currentLoc?.effectiveSource === 'gps'
        ? currentLoc.effectiveLocation
        : pos.existingTruck.gpsCurrentLoc;

    let finalLocation = pos.resolvedLocation;
    let finalLat = pos.resolvedLat;
    let finalLon = pos.resolvedLon;
    let finalResolutionMethod: FinalizedLocationPlan['finalResolutionMethod'] =
      pos.resolutionMethod ?? 'unknown';
    let finalGeofenceZoneId = pos.geofenceZoneId;

    if (pos.bucketKey !== null) {
      const address = addressResults.get(pos.bucketKey) ?? null;
      finalLocation = address ?? previousGpsLocation;

      if (address) {
        finalLat = pos.input.lat;
        finalLon = pos.input.lon;
        finalResolutionMethod = 'address';
        finalGeofenceZoneId =
          allZones.find((z) => z.geofenceName === address)?.id ?? null;

        newGeofenceObservations.push({
          geofenceName: address,
          lat: pos.input.lat,
          lon: pos.input.lon,
        });
      } else if (previousGpsLocation !== null) {
        finalResolutionMethod = 'previous';
      } else {
        finalResolutionMethod = 'unknown';
      }
    }

    const gpsLocationConfirmed = isConfirmedGpsLocationChange({
      hasLocationAnchor: pos.hasLocationAnchor,
      distanceMovedMeters: pos.distanceMoved,
      matchedGeofence: pos.matchedGeofence,
      previousGpsLocation,
    });

    finalizedPlan.push({
      ...pos,
      finalLocation,
      finalLat,
      finalLon,
      finalResolutionMethod,
      finalGeofenceZoneId,
      gpsLocationConfirmed,
    });
  }

  return { finalizedPlan, newGeofenceObservations };
}
