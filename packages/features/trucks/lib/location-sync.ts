import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import { geofenceZones, movements, trucks } from '@fleet/database/schema';
import {
  findMatchingGeofence,
  getDistanceMeters,
  learnGeofencePointsBatch,
} from './geofence';
import {
  isConfirmedGpsLocationChange,
  MOVEMENT_THRESHOLD_METERS,
  resolveCurrentLocation,
  resolveIdleTruckStatus,
} from './location-policy';

const ADDRESS_LOOKUP_CONCURRENCY = 3;

export interface TruckLocationInput {
  truckNum: string;
  newLat: number;
  newLon: number;
  speed: number;
}

export type ResolveTruckAddress = (
  lat: number,
  lon: number,
) => Promise<string | null>;

export async function processBatchTruckLocations(
  inputs: TruckLocationInput[],
  resolveAddress: ResolveTruckAddress,
): Promise<void> {
  if (inputs.length === 0) return;

  const locationUpdatedAt = new Date();
  const truckNums = inputs.map((truck) => truck.truckNum);
  const [existingTrucks, allZones] = await Promise.all([
    db.select().from(trucks).where(inArray(trucks.truckNum, truckNums)),
    db.select().from(geofenceZones),
  ]);
  if (existingTrucks.length === 0) return;

  const activeMovementRows = await db
    .select({ truckId: movements.truckId })
    .from(movements)
    .where(
      and(
        inArray(
          movements.truckId,
          existingTrucks.map((truck) => truck.id),
        ),
        eq(movements.status, 'in_progress'),
      ),
    );
  const activeMovementTruckIds = new Set(
    activeMovementRows.map((movement) => movement.truckId),
  );

  const truckMap = new Map(
    existingTrucks.map((truck) => [truck.truckNum, truck]),
  );
  const pendingAddressBuckets = new Map<string, { lat: number; lon: number }>();
  const plan = inputs
    .map((input) => {
      const existing = truckMap.get(input.truckNum);
      if (!existing) return null;

      const locationAnchor =
        existing.gpsLocationLat !== null && existing.gpsLocationLon !== null
          ? {
              lat: existing.gpsLocationLat,
              lon: existing.gpsLocationLon,
            }
          : null;
      const hasLocationAnchor = locationAnchor !== null;
      const distanceMoved = locationAnchor
        ? getDistanceMeters(
            locationAnchor.lat,
            locationAnchor.lon,
            input.newLat,
            input.newLon,
          )
        : Number.POSITIVE_INFINITY;

      const localMatch = findMatchingGeofence(
        allZones,
        input.newLat,
        input.newLon,
      );

      if (localMatch) {
        return {
          input,
          existing,
          resolvedLocation: localMatch,
          resolvedLat: input.newLat,
          resolvedLon: input.newLon,
          hasLocationAnchor,
          distanceMoved,
          matchedGeofence: localMatch,
          bucketKey: null,
        };
      }

      if (
        distanceMoved < MOVEMENT_THRESHOLD_METERS &&
        existing.gpsCurrentLoc !== null &&
        existing.gpsCurrentLoc !== 'pending'
      ) {
        return {
          input,
          existing,
          resolvedLocation: existing.gpsCurrentLoc,
          resolvedLat: existing.gpsLocationLat,
          resolvedLon: existing.gpsLocationLon,
          hasLocationAnchor,
          distanceMoved,
          matchedGeofence: null,
          bucketKey: null,
        };
      }

      const bucketKey = `${input.newLat.toFixed(3)},${input.newLon.toFixed(3)}`;
      if (!pendingAddressBuckets.has(bucketKey)) {
        pendingAddressBuckets.set(bucketKey, {
          lat: input.newLat,
          lon: input.newLon,
        });
      }

      return {
        input,
        existing,
        resolvedLocation: null,
        resolvedLat: existing.gpsLocationLat,
        resolvedLon: existing.gpsLocationLon,
        hasLocationAnchor,
        distanceMoved,
        matchedGeofence: null,
        bucketKey,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (plan.length === 0) return;

  const addressEntries = Array.from(pendingAddressBuckets.entries());
  const addressResults = new Map<string, string | null>();

  for (
    let index = 0;
    index < addressEntries.length;
    index += ADDRESS_LOOKUP_CONCURRENCY
  ) {
    const chunk = addressEntries.slice(
      index,
      index + ADDRESS_LOOKUP_CONCURRENCY,
    );
    await Promise.all(
      chunk.map(async ([key, coordinates]) => {
        const address = await resolveAddress(coordinates.lat, coordinates.lon);
        addressResults.set(key, address);
      }),
    );
  }

  const observations: Array<{
    geofenceName: string;
    lat: number;
    lon: number;
  }> = [];

  const valueRows = plan.map(
    ({
      input,
      existing,
      resolvedLocation,
      resolvedLat,
      resolvedLon,
      hasLocationAnchor,
      distanceMoved,
      matchedGeofence,
      bucketKey,
    }) => {
      let finalLocation = resolvedLocation;
      let finalLat = resolvedLat;
      let finalLon = resolvedLon;

      if (bucketKey !== null) {
        const address = addressResults.get(bucketKey) ?? null;
        finalLocation = address ?? existing.gpsCurrentLoc;
        if (address) {
          finalLat = input.newLat;
          finalLon = input.newLon;
          observations.push({
            geofenceName: address,
            lat: input.newLat,
            lon: input.newLon,
          });
        }
      }

      const gpsLocationConfirmed = isConfirmedGpsLocationChange({
        hasLocationAnchor,
        distanceMovedMeters: distanceMoved,
        matchedGeofence,
        previousGpsLocation: existing.gpsCurrentLoc,
      });
      const operationalLocation = resolveCurrentLocation({
        currentLocation: existing.currentLoc,
        currentLocationSource: existing.currentLocSource,
        gpsLocation: finalLocation,
        gpsLocationConfirmed,
        hasActiveMovement: activeMovementTruckIds.has(existing.id),
      });
      const status = activeMovementTruckIds.has(existing.id)
        ? existing.status
        : resolveIdleTruckStatus({
            currentStatus: existing.status,
            currentLocation: operationalLocation.location,
            geofences: allZones,
          });

      return sql`(${input.truckNum}, ${input.newLat}::double precision, ${input.newLon}::double precision, ${input.speed}::integer, ${operationalLocation.location}, ${operationalLocation.source}::truck_location_source, ${finalLocation}, ${finalLat}::double precision, ${finalLon}::double precision, ${status}::truck_status, ${locationUpdatedAt}::timestamptz)`;
    },
  );

  await db.execute(sql`
    UPDATE ${trucks} AS t
    SET
      lat = v.lat,
      lon = v.lon,
      speed = v.speed,
      current_loc = v.current_loc,
      current_loc_source = v.current_loc_source,
      gps_current_loc = v.gps_current_loc,
      gps_location_lat = v.gps_location_lat,
      gps_location_lon = v.gps_location_lon,
      status = v.status,
      location_updated_at = v.location_updated_at
    FROM (VALUES ${sql.join(valueRows, sql`, `)}) AS v(truck_num, lat, lon, speed, current_loc, current_loc_source, gps_current_loc, gps_location_lat, gps_location_lon, status, location_updated_at)
    WHERE t.truck_num = v.truck_num
  `);

  await learnGeofencePointsBatch(allZones, observations);
}
