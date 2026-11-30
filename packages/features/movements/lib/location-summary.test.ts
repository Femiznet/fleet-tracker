import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMovementLocationOptions,
  resolveMovementLocation,
  summarizeMovementLocations,
} from './location-summary';

const geofences = [
  { geofenceName: 'GASTECH PLANT', type: 'plant' },
  { geofenceName: 'SUMAL', type: 'customer' },
  { geofenceName: 'TEST YARD', type: 'other' },
] as const;

test('summarizes physical locations for trucks and skids by category', () => {
  const summary = summarizeMovementLocations(
    [
      { currentLoc: '  Gastech Plant ', count: 2 },
      { currentLoc: 'SUMAL', count: 1 },
      { currentLoc: 'Service Yard', count: 3 },
    ],
    [
      { currentLoc: 'GASTECH PLANT', count: 4 },
      { currentLoc: 'sumal', count: 2 },
      { currentLoc: 'PENDING', count: 1 },
    ],
    geofences,
  );

  assert.deepEqual(summary, [
    { category: 'plant', truckCount: 2, skidCount: 4 },
    { category: 'customer', truckCount: 1, skidCount: 2 },
    { category: 'outside_plant', truckCount: 3, skidCount: 1 },
  ]);
});

test('uses geofence names for search results and current location otherwise', () => {
  assert.deepEqual(resolveMovementLocation('sumal', geofences), {
    category: 'customer',
    locationName: 'SUMAL',
  });
  assert.deepEqual(resolveMovementLocation('Test Yard', geofences), {
    category: 'outside_plant',
    locationName: 'TEST YARD',
  });
  assert.deepEqual(resolveMovementLocation('Pending', geofences), {
    category: 'outside_plant',
    locationName: 'Location unavailable',
  });
});

test('builds unique location filters from geofences and observed locations', () => {
  assert.deepEqual(
    buildMovementLocationOptions(
      [
        { currentLoc: '  Gastech Plant ', count: 2 },
        { currentLoc: 'Remote yard', count: 1 },
      ],
      [{ currentLoc: 'sumal', count: 3 }],
      geofences,
    ),
    [
      { name: 'GASTECH PLANT', category: 'plant' },
      { name: 'Remote yard', category: 'outside_plant' },
      { name: 'SUMAL', category: 'customer' },
      { name: 'TEST YARD', category: 'outside_plant' },
    ],
  );
});

test('rejects normalized geofence names assigned conflicting types', () => {
  assert.throws(
    () =>
      summarizeMovementLocations(
        [{ currentLoc: 'North Yard', count: 1 }],
        [],
        [
          { geofenceName: 'North Yard', type: 'plant' },
          { geofenceName: ' north yard ', type: 'other' },
        ],
      ),
    /classified as multiple geofence types/,
  );
});
