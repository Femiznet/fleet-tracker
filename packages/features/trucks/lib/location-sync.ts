import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  geofenceZones,
  movements,
  truckCurrentLocations,
  truckLocationObservations,
  truckLocationResolutionMethodEnum,
  trucks,
  type TruckCurrentLocation,
} from '@fleet/database/schema';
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
  type OperationalTruckStatus,
} from './location-policy';

const ADDRESS_LOOKUP_CONCURRENCY = 3;

type TruckLocationResolutionMethod =
  (typeof truckLocationResolutionMethodEnum.enumValues)[number];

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

  const currentLocations = await db
    .select()
    .from(truckCurrentLocations)
    .where(
      inArray(
        truckCurrentLocations.truckId,
        existingTrucks.map((truck) => truck.id),
      ),
    );

  const activeMovementRows = await db
    .select({
      id: movements.id,
      truckId: movements.truckId,
      trackingMode: movements.trackingMode,
    })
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
  const activeMovementByTruckId = new Map(
    activeMovementRows.map((movement) => [movement.truckId, movement]),
  );
  const currentLocationByTruckId = new Map<string, TruckCurrentLocation>(
    currentLocations.map((location) => [location.truckId, location]),
  );

  const truckMap = new Map(
    existingTrucks.map((truck) => [truck.truckNum, truck]),
  );
  const pendingAddressBuckets = new Map<string, { lat: number; lon: number }>();
  const plan = inputs
    .map((input) => {
      const existing = truckMap.get(input.truckNum);
      if (!existing) return null;

      const currentLocation = currentLocationByTruckId.get(existing.id);
      const previousGpsLocation =
        currentLocation?.effectiveSource === 'gps'
          ? currentLocation.effectiveLocation
          : existing.gpsCurrentLoc;
      const previousGpsLat =
        currentLocation?.effectiveSource === 'gps'
          ? currentLocation.effectiveLat
          : existing.gpsLocationLat;
      const previousGpsLon =
        currentLocation?.effectiveSource === 'gps'
          ? currentLocation.effectiveLon
          : existing.gpsLocationLon;
      const locationAnchor =
        currentLocation?.effectiveSource === 'gps'
          ? {
              lat: currentLocation.effectiveLat,
              lon: currentLocation.effectiveLon,
            }
          : existing.gpsLocationLat !== null &&
              existing.gpsLocationLon !== null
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
        const geofenceZone = allZones.find(
          (zone) => zone.geofenceName === localMatch,
        );
        return {
          input,
          existing,
          resolvedLocation: localMatch,
          resolvedLat: input.newLat,
          resolvedLon: input.newLon,
          hasLocationAnchor,
          distanceMoved,
          matchedGeofence: localMatch,
          geofenceZoneId: geofenceZone?.id ?? null,
          resolutionMethod: 'geofence' as const,
          bucketKey: null,
        };
      }

      if (
        distanceMoved < MOVEMENT_THRESHOLD_METERS &&
        previousGpsLocation !== null &&
        previousGpsLocation !== 'pending'
      ) {
        return {
          input,
          existing,
          resolvedLocation: previousGpsLocation,
          resolvedLat: previousGpsLat,
          resolvedLon: previousGpsLon,
          hasLocationAnchor,
          distanceMoved,
          matchedGeofence: null,
          geofenceZoneId: null,
          resolutionMethod: 'previous' as const,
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
        geofenceZoneId: null,
        resolutionMethod: null,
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

  const resolvedPlan = plan.map(
    ({
      input,
      existing,
      resolvedLocation,
      resolvedLat,
      resolvedLon,
      hasLocationAnchor,
      distanceMoved,
      matchedGeofence,
      geofenceZoneId,
      resolutionMethod,
      bucketKey,
    }) => {
      let finalLocation = resolvedLocation;
      let finalLat = resolvedLat;
      let finalLon = resolvedLon;
      let finalResolutionMethod:
        | TruckLocationResolutionMethod
        | null = resolutionMethod;
      let finalGeofenceZoneId = geofenceZoneId;

      if (bucketKey !== null) {
        const address = addressResults.get(bucketKey) ?? null;
        const currentLocation = currentLocationByTruckId.get(existing.id);
        const previousGpsLocation =
          currentLocation?.effectiveSource === 'gps'
            ? currentLocation.effectiveLocation
            : existing.gpsCurrentLoc;
        finalLocation = address ?? previousGpsLocation;
        if (address) {
          finalLat = input.newLat;
          finalLon = input.newLon;
          finalResolutionMethod = 'address';
          finalGeofenceZoneId =
            allZones.find((zone) => zone.geofenceName === address)?.id ?? null;
          observations.push({
            geofenceName: address,
            lat: input.newLat,
            lon: input.newLon,
          });
        } else if (previousGpsLocation !== null) {
          finalResolutionMethod = 'previous';
        } else {
          finalResolutionMethod = 'unknown';
        }
      }

      const currentLocation = currentLocationByTruckId.get(existing.id);
      const previousGpsLocation =
        currentLocation?.effectiveSource === 'gps'
          ? currentLocation.effectiveLocation
          : existing.gpsCurrentLoc;
      const gpsLocationConfirmed = isConfirmedGpsLocationChange({
        hasLocationAnchor,
        distanceMovedMeters: distanceMoved,
        matchedGeofence,
        previousGpsLocation,
      });

      return {
        input,
        existing,
        finalLocation,
        finalLat,
        finalLon,
        finalResolutionMethod,
        finalGeofenceZoneId,
        gpsLocationConfirmed,
      };
    },
  );

  type EffectiveLocationRow = {
    input: TruckLocationInput;
    existing: (typeof existingTrucks)[number];
    operationalLocation: {
      location: string;
      source: 'gps' | 'manual';
    };
    finalLocation: string | null;
    finalLat: number | null;
    finalLon: number | null;
    status: OperationalTruckStatus;
  };

  await db.transaction(async (tx) => {
    const manualBackfillRows = existingTrucks
      .filter(
        (truck) =>
          truck.currentLocSource === 'manual' &&
          !currentLocationByTruckId.has(truck.id),
      )
      .map((truck) => ({
        truckId: truck.id,
        source: 'manual' as const,
        observedAt: truck.locationUpdatedAt ?? locationUpdatedAt,
        receivedAt: locationUpdatedAt,
        lat: truck.gpsLocationLat ?? truck.lat,
        lon: truck.gpsLocationLon ?? truck.lon,
        resolvedLocation: truck.currentLoc,
        resolutionMethod: 'manual' as const,
      }));

    if (manualBackfillRows.length > 0) {
      const manualObservations = await tx
        .insert(truckLocationObservations)
        .values(manualBackfillRows)
        .returning();

      for (const observation of manualObservations) {
        const [currentLocation] = await tx
          .insert(truckCurrentLocations)
          .values({
            truckId: observation.truckId,
            observationId: observation.id,
            effectiveLocation: observation.resolvedLocation,
            effectiveLat: observation.lat,
            effectiveLon: observation.lon,
            effectiveSource: observation.source,
            effectiveAt: observation.observedAt,
          })
          .onConflictDoUpdate({
            target: truckCurrentLocations.truckId,
            set: {
              observationId: observation.id,
              effectiveLocation: observation.resolvedLocation,
              effectiveLat: observation.lat,
              effectiveLon: observation.lon,
              effectiveSource: observation.source,
              effectiveAt: observation.observedAt,
            },
          })
          .returning();

        if (!currentLocation) {
          throw new Error(
            `Failed to create current location for truck ${observation.truckId}`,
          );
        }
        currentLocationByTruckId.set(observation.truckId, currentLocation);
      }
    }

    const effectiveRows: EffectiveLocationRow[] = [];

    for (const item of resolvedPlan) {
      const [observation] = await tx
        .insert(truckLocationObservations)
        .values({
          truckId: item.existing.id,
          movementId:
            activeMovementByTruckId.get(item.existing.id)?.id ?? null,
          source: 'gps',
          observedAt: locationUpdatedAt,
          receivedAt: locationUpdatedAt,
          lat: item.input.newLat,
          lon: item.input.newLon,
          resolvedLocation: item.finalLocation ?? 'pending',
          geofenceZoneId: item.finalGeofenceZoneId,
          resolutionMethod:
            item.finalResolutionMethod as TruckLocationResolutionMethod,
        })
        .returning();

      if (!observation) {
        throw new Error(
          `Failed to record location observation for truck ${item.existing.id}`,
        );
      }

      const currentLocation = currentLocationByTruckId.get(
        item.existing.id,
      );
      const operationalLocation = resolveCurrentLocation({
        currentLocation:
          currentLocation?.effectiveLocation ?? item.existing.currentLoc,
        currentLocationSource:
          currentLocation?.effectiveSource ??
          item.existing.currentLocSource,
        gpsLocation: item.finalLocation,
        gpsLocationConfirmed: item.gpsLocationConfirmed,
        activeTrackingMode:
          activeMovementByTruckId.get(item.existing.id)?.trackingMode,
      });

      if (
        operationalLocation.source === 'gps' &&
        item.finalLocation !== null
      ) {
        const [currentLocationRow] = await tx
          .insert(truckCurrentLocations)
          .values({
            truckId: item.existing.id,
            observationId: observation.id,
            effectiveLocation: operationalLocation.location,
            effectiveLat: item.input.newLat,
            effectiveLon: item.input.newLon,
            effectiveSource: operationalLocation.source,
            effectiveAt: observation.observedAt,
          })
          .onConflictDoUpdate({
            target: truckCurrentLocations.truckId,
            set: {
              observationId: observation.id,
              effectiveLocation: operationalLocation.location,
              effectiveLat: item.input.newLat,
              effectiveLon: item.input.newLon,
              effectiveSource: operationalLocation.source,
              effectiveAt: observation.observedAt,
            },
          })
          .returning();

        if (!currentLocationRow) {
          throw new Error(
            `Failed to update current location for truck ${item.existing.id}`,
          );
        }
        currentLocationByTruckId.set(
          item.existing.id,
          currentLocationRow,
        );
      }

      const status = resolveIdleTruckStatus({
        currentStatus: item.existing.status,
        currentLocation: operationalLocation.location,
        hasActiveMovement: activeMovementTruckIds.has(item.existing.id),
        geofences: allZones,
      });

      effectiveRows.push({
        input: item.input,
        existing: item.existing,
        operationalLocation,
        finalLocation: item.finalLocation,
        finalLat: item.finalLat,
        finalLon: item.finalLon,
        status,
      });
    }

    const valueRows = effectiveRows.map(
      ({
        input,
        operationalLocation,
        finalLocation,
        finalLat,
        finalLon,
        status,
      }) =>
        sql`(${input.truckNum}, ${input.newLat}::double precision, ${input.newLon}::double precision, ${input.speed}::integer, ${operationalLocation.location}, ${operationalLocation.source}::truck_location_source, ${finalLocation}, ${finalLat}::double precision, ${finalLon}::double precision, ${status}::truck_status, ${locationUpdatedAt}::timestamptz)`,
    );

    await tx.execute(sql`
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
  });

  await learnGeofencePointsBatch(allZones, observations);
}
