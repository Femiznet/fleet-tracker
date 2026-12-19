import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isConfirmedGpsLocationChange,
  resolveCurrentLocation,
  resolveTruckZone,
  resolveTruckOperationalStatus,
} from './location-policy';

test('does not treat the first GPS fix as a confirmed location change', () => {
  assert.equal(
    isConfirmedGpsLocationChange({
      hasLocationAnchor: false,
      distanceMovedMeters: Number.POSITIVE_INFINITY,
      matchedGeofence: 'Customer Site',
      previousGpsLocation: null,
    }),
    false,
  );
});

test('confirms GPS movement at the 150 meter threshold', () => {
  assert.equal(
    isConfirmedGpsLocationChange({
      hasLocationAnchor: true,
      distanceMovedMeters: 150,
      matchedGeofence: null,
      previousGpsLocation: 'Customer Site',
    }),
    true,
  );
});

test('does not confirm sub-threshold movement in the same geofence', () => {
  assert.equal(
    isConfirmedGpsLocationChange({
      hasLocationAnchor: true,
      distanceMovedMeters: 149,
      matchedGeofence: 'Customer Site',
      previousGpsLocation: 'customer site',
    }),
    false,
  );
});

test('confirms a geofence change even below the movement threshold', () => {
  assert.equal(
    isConfirmedGpsLocationChange({
      hasLocationAnchor: true,
      distanceMovedMeters: 20,
      matchedGeofence: 'GASTECH PLANT',
      previousGpsLocation: 'Customer Site',
    }),
    true,
  );
});

test('keeps the manual location until GPS confirms a change', () => {
  assert.deepEqual(
    resolveCurrentLocation({
      currentLocation: 'GASTECH PLANT',
      currentLocationSource: 'manual',
      gpsLocation: 'Customer Site',
      gpsLocationConfirmed: false,
    }),
    { location: 'GASTECH PLANT', source: 'manual' },
  );
});

test('uses GPS location when the current source is GPS', () => {
  assert.deepEqual(
    resolveCurrentLocation({
      currentLocation: 'GASTECH PLANT',
      currentLocationSource: 'gps',
      gpsLocation: 'Customer Site',
      gpsLocationConfirmed: true,
    }),
    { location: 'Customer Site', source: 'gps' },
  );
});

test('keeps a confirmed manual location after a manual movement ends', () => {
  assert.deepEqual(
    resolveCurrentLocation({
      currentLocation: 'GASTECH PLANT',
      currentLocationSource: 'manual',
      gpsLocation: 'Customer Site',
      gpsLocationConfirmed: true,
    }),
    { location: 'GASTECH PLANT', source: 'manual' },
  );
});

test('allows GPS to override manual location during an active live movement', () => {
  assert.deepEqual(
    resolveCurrentLocation({
      currentLocation: 'Customer Site',
      currentLocationSource: 'manual',
      gpsLocation: 'Nearby Address',
      gpsLocationConfirmed: true,
      activeTrackingMode: 'live',
    }),
    { location: 'Nearby Address', source: 'gps' },
  );
});

test('keeps manual location during an active manual movement', () => {
  assert.deepEqual(
    resolveCurrentLocation({
      currentLocation: 'Customer Site',
      currentLocationSource: 'manual',
      gpsLocation: 'Nearby Address',
      gpsLocationConfirmed: true,
      activeTrackingMode: 'manual',
    }),
    { location: 'Customer Site', source: 'manual' },
  );
});

test('keeps manual location when live GPS is not confirmed', () => {
  assert.deepEqual(
    resolveCurrentLocation({
      currentLocation: 'Customer Site',
      currentLocationSource: 'manual',
      gpsLocation: 'Nearby Address',
      gpsLocationConfirmed: false,
      activeTrackingMode: 'live',
    }),
    { location: 'Customer Site', source: 'manual' },
  );
});

test('resolves physical zone from geofence type', () => {
  const geofences = [
    { geofenceName: 'GASTECH PLANT', type: 'plant' as const },
    { geofenceName: 'Customer Site', type: 'customer' as const },
  ];

  assert.equal(
    resolveTruckZone({ currentLocation: ' Gastech Plant ', geofences }),
    'in_plant',
  );
  assert.equal(
    resolveTruckZone({ currentLocation: ' customer site ', geofences }),
    'at_destination',
  );
  assert.equal(
    resolveTruckZone({ currentLocation: 'Unknown Road', geofences }),
    'in_transit',
  );
  assert.equal(
    resolveTruckZone({ currentLocation: 'pending', geofences }),
    'unknown',
  );
});

test('resolves operational status from zone, current status, and active movement', () => {
  // 1. Maintenance is always locked
  assert.equal(
    resolveTruckOperationalStatus({
      currentStatus: 'maintenance',
      zone: 'in_plant',
      hasActiveMovement: false,
    }),
    'maintenance',
  );

  // 2. Active movement always sets status to dispatched (unless in maintenance)
  assert.equal(
    resolveTruckOperationalStatus({
      currentStatus: 'available',
      zone: 'at_destination',
      hasActiveMovement: true,
    }),
    'dispatched',
  );

  // 3. Inside plant: standby stays standby, others become available
  assert.equal(
    resolveTruckOperationalStatus({
      currentStatus: 'standby',
      zone: 'in_plant',
      hasActiveMovement: false,
    }),
    'standby',
  );
  assert.equal(
    resolveTruckOperationalStatus({
      currentStatus: 'dispatched',
      zone: 'in_plant',
      hasActiveMovement: false,
    }),
    'available',
  );

  // 4. Outside plant with no active movement: dispatched falls back to standby
  assert.equal(
    resolveTruckOperationalStatus({
      currentStatus: 'dispatched',
      zone: 'at_destination',
      hasActiveMovement: false,
    }),
    'standby',
  );
});

