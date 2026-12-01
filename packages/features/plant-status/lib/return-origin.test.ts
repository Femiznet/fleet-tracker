import assert from 'node:assert/strict';
import test from 'node:test';
import { getReturningFromLabel } from './return-origin';

test('omits unknown and pending return origins while preserving geofence names', () => {
  assert.equal(getReturningFromLabel(' unknown '), null);
  assert.equal(getReturningFromLabel('PENDING'), null);
  assert.equal(getReturningFromLabel(null), null);
  assert.equal(getReturningFromLabel('  CUSTOMER YARD  '), 'CUSTOMER YARD');
});
