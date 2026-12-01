import assert from 'node:assert/strict';
import test from 'node:test';
import { getDefaultReturningFromGeofenceId } from './return-origin';

const geofences = [
  { id: 'mtn-id', name: 'MTN Ibadan' },
  { id: 'yard-id', name: 'Customer Yard' },
];

test('defaults to the matching geofence regardless of case and whitespace', () => {
  assert.equal(
    getDefaultReturningFromGeofenceId('  mtn ibadan ', geofences),
    'mtn-id',
  );
});

test('leaves unknown, pending, and unmatched locations unselected', () => {
  assert.equal(getDefaultReturningFromGeofenceId('unknown', geofences), '');
  assert.equal(getDefaultReturningFromGeofenceId('PENDING', geofences), '');
  assert.equal(getDefaultReturningFromGeofenceId('Other Site', geofences), '');
});
