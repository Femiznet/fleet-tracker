import { sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  truckCurrentLocations,
  truckLocationObservations,
  type GeofenceZone,
  type TruckCurrentLocation,
} from '@fleet/database/schema';
import { trucks, type Truck } from "../schema";
import type { FinalizedLocationPlan } from './buckets';
import {
  resolveCurrentLocation,
  resolveTruckZone,
  resolveTruckOperationalStatus,
} from './location-policy';

interface ActiveMovementInfo {
  id: string;
  truckId: string;
  trackingMode: "manual" | "live";
}

export async function persistTruckLocationBatch(params: {
  finalizedPlan: FinalizedLocationPlan[];
  existingTrucks: Truck[];
  allZones: GeofenceZone[];
  currentLocationByTruckId: Map<string, TruckCurrentLocation>;
  activeMovementByTruckId: Map<string, ActiveMovementInfo>;
  locationUpdatedAt: Date;
}): Promise<void> {
  const {
    finalizedPlan,
    existingTrucks,
    allZones,
    currentLocationByTruckId,
    activeMovementByTruckId,
    locationUpdatedAt,
  } = params;

  if (finalizedPlan.length === 0) return;

  await db.transaction(async (tx) => {
    // 1. Bulk Backfill Manual Locations (if any are missing in truckCurrentLocations)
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
      const insertedManual = await tx
        .insert(truckLocationObservations)
        .values(manualBackfillRows)
        .returning();

      const manualCurrentRows = insertedManual.map((obs) => ({
        truckId: obs.truckId,
        observationId: obs.id,
        effectiveLocation: obs.resolvedLocation,
        effectiveLat: obs.lat,
        effectiveLon: obs.lon,
        effectiveSource: obs.source,
        effectiveAt: obs.observedAt,
      }));

      await tx
        .insert(truckCurrentLocations)
        .values(manualCurrentRows)
        .onConflictDoUpdate({
          target: truckCurrentLocations.truckId,
          set: {
            observationId: sql`excluded.observation_id`,
            effectiveLocation: sql`excluded.effective_location`,
            effectiveLat: sql`excluded.effective_lat`,
            effectiveLon: sql`excluded.effective_lon`,
            effectiveSource: sql`excluded.effective_source`,
            effectiveAt: sql`excluded.effective_at`,
          },
        });
    }

    // 2. Bulk Insert ALL GPS Observations in ONE query (replaces the N+1 loop!)
    const observationPayloads = finalizedPlan.map((item) => ({
      truckId: item.existingTruck.id,
      movementId: activeMovementByTruckId.get(item.existingTruck.id)?.id ?? null,
      source: 'gps' as const,
      observedAt: locationUpdatedAt,
      receivedAt: locationUpdatedAt,
      lat: item.input.lat,
      lon: item.input.lon,
      resolvedLocation: item.finalLocation ?? 'pending',
      geofenceZoneId: item.finalGeofenceZoneId,
      resolutionMethod: item.finalResolutionMethod,
    }));

    const insertedObservations = await tx
      .insert(truckLocationObservations)
      .values(observationPayloads)
      .returning();

    const observationByTruckId = new Map(
      insertedObservations.map((obs) => [obs.truckId, obs]),
    );

    // 3. Prepare Current Locations & Truck Updates in Memory
    const currentLocationUpserts: Array<{
      truckId: string;
      observationId: string;
      effectiveLocation: string;
      effectiveLat: number;
      effectiveLon: number;
      effectiveSource: 'gps';
      effectiveAt: Date;
    }> = [];

    const truckUpdateRows = finalizedPlan.map((item) => {
      const truck = item.existingTruck;
      const currentLoc = currentLocationByTruckId.get(truck.id);
      const activeMovement = activeMovementByTruckId.get(truck.id);

      const operationalLocation = resolveCurrentLocation({
        currentLocation: currentLoc?.effectiveLocation ?? truck.currentLoc,
        currentLocationSource:
          currentLoc?.effectiveSource ?? truck.currentLocSource,
        gpsLocation: item.finalLocation,
        gpsLocationConfirmed: item.gpsLocationConfirmed,
        activeTrackingMode: activeMovement?.trackingMode,
      });

      if (operationalLocation.source === 'gps' && item.finalLocation !== null) {
        const obs = observationByTruckId.get(truck.id)!;
        currentLocationUpserts.push({
          truckId: truck.id,
          observationId: obs.id,
          effectiveLocation: operationalLocation.location,
          effectiveLat: item.input.lat,
          effectiveLon: item.input.lon,
          effectiveSource: 'gps',
          effectiveAt: obs.observedAt,
        });
      }

      // 1. Resolve physical Zone using your geofence types ('plant', 'customer', etc.)
      const nextZone = allZones.length === 0 ? 'unknown' : resolveTruckZone({
        currentLocation: operationalLocation.location,
        geofences: allZones,
      });

      // 2. Resolve Operational Status using your clean rules
      const nextStatus = resolveTruckOperationalStatus({
        currentStatus: truck.status,
        zone: nextZone,
        hasActiveMovement: Boolean(activeMovement),
      });
      
      return sql`(
        ${truck.truckNum},
        ${item.input.lat}::double precision,
        ${item.input.lon}::double precision,
        ${item.input.speed}::integer,
        ${nextZone}::truck_zone,
        ${operationalLocation.location},
        ${operationalLocation.source}::truck_location_source,
        ${item.finalLocation},
        ${item.finalLat}::double precision,
        ${item.finalLon}::double precision,
        ${nextStatus}::truck_status,
        ${locationUpdatedAt}::timestamptz
      )`;
    });

    
    // 4. Bulk Upsert truckCurrentLocations in ONE query
    if (currentLocationUpserts.length > 0) {
      await tx
        .insert(truckCurrentLocations)
        .values(currentLocationUpserts)
        .onConflictDoUpdate({
          target: truckCurrentLocations.truckId,
          set: {
            observationId: sql`excluded.observation_id`,
            effectiveLocation: sql`excluded.effective_location`,
            effectiveLat: sql`excluded.effective_lat`,
            effectiveLon: sql`excluded.effective_lon`,
            effectiveSource: sql`excluded.effective_source`,
            effectiveAt: sql`excluded.effective_at`,
          },
        });
    }

    // 5. Bulk Update trucks in ONE query (Notice: We do NOT overwrite maintenance/dispatched!)
    await tx.execute(sql`
      UPDATE ${trucks} AS t
      SET
        lat = v.lat,
        lon = v.lon,
        speed = v.speed,
        zone = v.zone,
        current_loc = v.current_loc,
        current_loc_source = v.current_loc_source,
        gps_current_loc = v.gps_current_loc,
        gps_location_lat = v.gps_location_lat,
        gps_location_lon = v.gps_location_lon,
        status = CASE
          WHEN t.status IN ('maintenance', 'dispatched') THEN t.status
          ELSE v.status
        END,
        location_updated_at = v.location_updated_at
      FROM (VALUES ${sql.join(truckUpdateRows, sql`, `)}) AS v(
        truck_num, lat, lon, speed, zone, current_loc, current_loc_source,
        gps_current_loc, gps_location_lat, gps_location_lon, status, location_updated_at
      )
      WHERE t.truck_num = v.truck_num
    `);
  });
}
