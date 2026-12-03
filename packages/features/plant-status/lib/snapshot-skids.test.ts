import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlantFleetSnapshot } from '@fleet/database/schema';
import {
  addSkidToPlantSnapshot,
  type PlantSkidSnapshotAsset,
} from './snapshot-skids';

function createSnapshot(): PlantFleetSnapshot {
  return {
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
}

function createSkid(
  overrides: Partial<PlantSkidSnapshotAsset> = {},
): PlantSkidSnapshotAsset {
  return {
    customerId: null,
    customerName: null,
    skidNum: 'SKID-1',
    status: 'available',
    state: 'empty',
    isForWashing: false,
    isNew: false,
    maintenanceNote: null,
    plantStatusPriority: null,
    ...overrides,
  };
}

test('includes every plant-located empty skid regardless of operational status', () => {
  const snapshot = createSnapshot();

  addSkidToPlantSnapshot(snapshot, createSkid({ status: 'available' }));
  addSkidToPlantSnapshot(
    snapshot,
    createSkid({ skidNum: 'SKID-2', status: 'at_customer' }),
  );
  addSkidToPlantSnapshot(
    snapshot,
    createSkid({
      skidNum: 'SKID-3',
      customerId: 'customer-id',
      customerName: 'Customer',
      status: 'in_transit',
    }),
  );

  assert.deepEqual(snapshot.skidsEmpty.gastech, ['SKID-1', 'SKID-2']);
  assert.deepEqual(snapshot.skidsEmpty.customer, ['Customer(SKID-3)']);
});

test('keeps customer loading states in customer sections and maintenance separate', () => {
  const snapshot = createSnapshot();

  addSkidToPlantSnapshot(
    snapshot,
    createSkid({
      customerId: 'customer-id',
      customerName: 'Customer',
      state: 'loading',
    }),
  );
  addSkidToPlantSnapshot(
    snapshot,
    createSkid({
      skidNum: 'SKID-2',
      status: 'maintenance',
    }),
  );

  assert.deepEqual(snapshot.skidsLoading.customer, ['Customer(SKID-1)']);
  assert.deepEqual(
    snapshot.maintenance.skids.map(({ skidNum }) => skidNum),
    ['SKID-2'],
  );
});
