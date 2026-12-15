import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isConfirmedGpsLocationChange,
  resolveCurrentLocation,
  resolveIdleTruckStatus,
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

test('reconciles an idle truck status from its resolved geofence', () => {
  const geofences = [
    { geofenceName: 'GASTECH PLANT', type: 'plant' as const },
    { geofenceName: 'Customer Site', type: 'customer' as const },
  ];

  assert.equal(
    resolveIdleTruckStatus({
      currentStatus: 'standby',
      currentLocation: ' customer site ',
      geofences,
    }),
    'at_customer',
  );
  assert.equal(
    resolveIdleTruckStatus({
      currentStatus: 'at_customer',
      currentLocation: 'Gastech Plant',
      geofences,
    }),
    'available',
  );
  assert.equal(
    resolveIdleTruckStatus({
      currentStatus: 'maintenance',
      currentLocation: 'GASTECH PLANT',
      geofences,
    }),
    'maintenance',
  );

  assert.equal(
    resolveIdleTruckStatus({
      currentStatus: 'standby',
      currentLocation: ' GASTECH PLANT ',
      geofences,
    }),
    'standby',
  );

  assert.equal(
    resolveIdleTruckStatus({
      currentStatus: 'available',
      currentLocation: 'Unknown Location',
      geofences,
    }),
    'in_transit',
  );

  assert.equal(
    resolveIdleTruckStatus({
      currentStatus: 'at_customer',
      currentLocation: 'Customer Site',
      hasActiveMovement: true,
      geofences,
    }),
    'in_transit',
  );
});
