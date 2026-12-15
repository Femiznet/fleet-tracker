import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { dbtx } from '@fleet/database';
import type { DbTransaction } from '@fleet/database';
import {
  customerSkidLoadings,
  customers,
  geofenceZones,
  movements,
  skids,
  trips,
  truckCurrentLocations,
  trucks,
  type PlantFleetSnapshot,
} from '@fleet/database/schema';
import { isPlantStatusTruckEligible } from './truck-eligibility';
import { getReturningFromLabel } from './return-origin';
import { addSkidToPlantSnapshot } from './snapshot-skids';

export async function getLivePlantFleetSnapshot(
  tx?: DbTransaction,
): Promise<PlantFleetSnapshot> {
  const conn = dbtx(tx);

  const [allSkids, customerLoadings, allTrucks, activeMovements] =
    await Promise.all([
      conn
        .select({
          id: skids.id,
          customerId: skids.customerId,
          customerName: customers.name,
          skidNum: skids.skidNum,
          status: skids.status,
          state: skids.state,
          isForWashing: skids.isForWashing,
          isNew: skids.isNew,
          maintenanceNote: skids.maintenanceNote,
          plantStatusPriority: skids.plantStatusPriority,
        })
        .from(skids)
        .leftJoin(customers, eq(skids.customerId, customers.id))
        .innerJoin(
          geofenceZones,
          sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
        )
        .where(
          and(
            eq(geofenceZones.type, 'plant'),
            sql`UPPER(TRIM(${geofenceZones.geofenceName})) = 'GASTECH PLANT'`,
          ),
        ),

      conn
        .select({
          skidNum: customerSkidLoadings.skidNum,
          state: customerSkidLoadings.state,
          customerName: sql<string>`COALESCE(${customerSkidLoadings.customerName}, ${customers.name}, '')`,
        })
        .from(customerSkidLoadings)
        .leftJoin(customers, eq(customerSkidLoadings.customerId, customers.id))
        .where(isNull(customerSkidLoadings.dispatchedAt)),

      conn
        .select({
          id: trucks.id,
          truckNum: trucks.truckNum,
          slugNum: trucks.slugNum,
          status: trucks.operationalState,
          currentLoc: sql<string>`
            COALESCE(
              ${truckCurrentLocations.effectiveLocation},
              ${trucks.currentLoc}
            )
          `,
          maintenanceNote: trucks.maintenanceNote,
        })
        .from(trucks)
        .leftJoin(
          truckCurrentLocations,
          eq(truckCurrentLocations.truckId, trucks.id),
        )
        .where(
          inArray(trucks.operationalState, [
            'available',
            'standby',
            'maintenance',
          ]),
        ),

      conn
        .select({
          id: movements.id,
          truckId: trucks.id,
          truckNum: trucks.truckNum,
          slugNum: trucks.slugNum,
          customerName: customers.name,
          tripDirection: trips.direction,
          tripOrigin: trips.origin,
        })
        .from(movements)
        .innerJoin(trucks, eq(movements.truckId, trucks.id))
        .leftJoin(customers, eq(movements.customerId, customers.id))
        .leftJoin(
          trips,
          and(
            eq(trips.movementId, movements.id),
            eq(trips.status, 'in_transit'),
          ),
        )
        .where(eq(movements.status, 'in_progress')),
    ]);

  const snapshot: PlantFleetSnapshot = {
    skidsLoading: { customer: [], gastech: [] },
    skidsOnHold: [],
    skidsLoaded: { customer: [], gastech: [] },
    skidsEmpty: { customer: [], gastech: [] },
    newLoadedSkids: [],
    skidsForWashing: [],
    trucksOnGround: [],
    standbyTrucks: [],
    trucksInTransit: [],
    returningTrucks: [],
    maintenance: { skids: [], trucks: [] },
  };

  for (const loading of customerLoadings) {
    const name = loading.customerName.trim();
    const label = name ? `${name}(${loading.skidNum})` : loading.skidNum;
    if (loading.state === 'on_hold') {
      snapshot.skidsOnHold.push(label);
    } else if (loading.state === 'loading') {
      snapshot.skidsLoading.customer.push(label);
    } else if (loading.state === 'loaded') {
      snapshot.skidsLoaded.customer.push(label);
    } else {
      snapshot.skidsEmpty.customer.push(label);
    }
  }

  for (const skid of allSkids) {
    addSkidToPlantSnapshot(snapshot, skid);
  }

  const eligibleMovements = activeMovements.filter((movement) =>
    isPlantStatusTruckEligible(movement.truckNum),
  );
  const maintenanceTruckIds = new Set<string>();
  const activeTruckIds = new Set(
    eligibleMovements.map((movement) => movement.truckId),
  );
  for (const truck of allTrucks) {
    if (!isPlantStatusTruckEligible(truck.truckNum)) continue;
    if (truck.status !== 'maintenance' && activeTruckIds.has(truck.id)) {
      continue;
    }

    if (truck.status === 'maintenance') {
      maintenanceTruckIds.add(truck.id);
      snapshot.maintenance.trucks.push({
        truckNum: truck.truckNum,
        slugNum: truck.slugNum ?? truck.truckNum,
        maintenanceNote: truck.maintenanceNote,
      });
    } else if (truck.status === 'standby') {
      snapshot.standbyTrucks.push(truck.slugNum ?? truck.truckNum);
    } else if (
      truck.status === 'available' &&
      truck.currentLoc.trim() === 'GASTECH PLANT'
    ) {
      snapshot.trucksOnGround.push(truck.slugNum ?? truck.truckNum);
    }
  }

  const movementByTruck = new Map<string, (typeof activeMovements)[number]>();
  for (const movement of eligibleMovements) {
    if (maintenanceTruckIds.has(movement.truckId)) continue;
    const current = movementByTruck.get(movement.truckId);
    if (!current || movement.tripDirection === 'inbound') {
      movementByTruck.set(movement.truckId, movement);
    }
  }

  for (const movement of movementByTruck.values()) {
    if (movement.tripDirection === 'inbound') {
      snapshot.returningTrucks.push({
        movementId: movement.id,
        truckNum: movement.truckNum,
        slugNum: movement.slugNum ?? movement.truckNum,
        returningFrom: getReturningFromLabel(movement.tripOrigin),
      });
    } else if (movement.tripDirection === 'outbound') {
      snapshot.trucksInTransit.push({
        movementId: movement.id,
        truckNum: movement.truckNum,
        slugNum: movement.slugNum ?? movement.truckNum,
        customer: movement.customerName ?? 'Unknown',
      });
    }
  }

  return snapshot;
}
