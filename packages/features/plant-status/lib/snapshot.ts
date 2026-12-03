import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { dbtx } from '@fleet/database';
import type { DbTransaction } from '@fleet/database';
import {
  customerSkidLoadings,
  customers,
  movements,
  skids,
  trips,
  trucks,
  type PlantFleetSnapshot,
} from '@fleet/database/schema';
import { isPlantStatusTruckEligible } from './truck-eligibility';
import { getReturningFromLabel } from './return-origin';

function customerSkidLabel(skidNum: string, customerName: string) {
  const name = customerName.trim();
  return name ? `${name}(${skidNum})` : skidNum;
}

export async function getLivePlantFleetSnapshot(
  tx?: DbTransaction,
): Promise<PlantFleetSnapshot> {
  const conn = dbtx(tx);

  const [allSkids, customerLoadings, allTrucks, activeMovements] =
    await Promise.all([
      conn
        .select({
          id: skids.id,
          skidNum: skids.skidNum,
          status: skids.status,
          state: skids.state,
          isForWashing: skids.isForWashing,
          isNew: skids.isNew,
          maintenanceNote: skids.maintenanceNote,
          plantStatusPriority: skids.plantStatusPriority,
        })
        .from(skids)
        .where(
          and(
            isNull(skids.customerId),
            or(
              and(
                eq(skids.status, 'maintenance'),
                sql`TRIM(${skids.currentLoc}) = 'GASTECH PLANT'`,
              ),
              and(
                eq(skids.status, 'available'),
                sql`TRIM(${skids.currentLoc}) = 'GASTECH PLANT'`,
              ),
            ),
            or(
              eq(skids.locationVerificationStatus, 'in_plant'),
              and(
                isNull(skids.locationVerificationStatus),
                sql`TRIM(${skids.currentLoc}) = 'GASTECH PLANT'`,
              ),
            ),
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
          status: trucks.status,
          currentLoc: trucks.currentLoc,
          maintenanceNote: trucks.maintenanceNote,
        })
        .from(trucks)
        .where(inArray(trucks.status, ['available', 'standby', 'maintenance'])),

      conn
        .select({
          id: movements.id,
          truckId: trucks.id,
          truckNum: trucks.truckNum,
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
    const label = customerSkidLabel(loading.skidNum, loading.customerName);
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
    const isInMaintenance = skid.status === 'maintenance';
    const hasWashing = skid.isForWashing;
    const washingHasPriority =
      hasWashing &&
      (!isInMaintenance || skid.plantStatusPriority === 'washing');

    if (washingHasPriority) {
      snapshot.skidsForWashing.push({
        skidNum: skid.skidNum,
        state: skid.state,
        isInMaintenance,
        maintenanceNote: skid.maintenanceNote,
      });
      continue;
    }

    if (isInMaintenance) {
      snapshot.maintenance.skids.push({
        skidNum: skid.skidNum,
        state: skid.state,
        isForWashing: hasWashing,
        isNew: skid.isNew,
        maintenanceNote: skid.maintenanceNote,
      });
      continue;
    }

    if (skid.state === 'on_hold') {
      snapshot.skidsOnHold.push(skid.skidNum);
    } else if (skid.isNew && skid.state === 'loaded') {
      snapshot.newLoadedSkids.push(skid.skidNum);
    } else if (skid.state === 'loading') {
      snapshot.skidsLoading.gastech.push(skid.skidNum);
    } else if (skid.state === 'loaded') {
      snapshot.skidsLoaded.gastech.push(skid.skidNum);
    } else if (skid.state === 'empty') {
      snapshot.skidsEmpty.gastech.push(skid.skidNum);
    }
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
        maintenanceNote: truck.maintenanceNote,
      });
    } else if (truck.status === 'standby') {
      snapshot.standbyTrucks.push(truck.truckNum);
    } else if (
      truck.status === 'available' &&
      truck.currentLoc.trim() === 'GASTECH PLANT'
    ) {
      snapshot.trucksOnGround.push(truck.truckNum);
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
        returningFrom: getReturningFromLabel(movement.tripOrigin),
      });
    } else if (movement.tripDirection === 'outbound') {
      snapshot.trucksInTransit.push({
        movementId: movement.id,
        truckNum: movement.truckNum,
        customer: movement.customerName ?? 'Unknown',
      });
    }
  }

  return snapshot;
}
