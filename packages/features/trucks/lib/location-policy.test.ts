import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isConfirmedGpsLocationChange,
  resolveCurrentLocation,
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

test('resumes GPS as the location source after a confirmed change', () => {
  assert.deepEqual(
    resolveCurrentLocation({
      currentLocation: 'GASTECH PLANT',
      currentLocationSource: 'manual',
      gpsLocation: 'Customer Site',
      gpsLocationConfirmed: true,
    }),
    { location: 'Customer Site', source: 'gps' },
  );
});
