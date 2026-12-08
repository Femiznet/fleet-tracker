import assert from 'node:assert/strict';
import test from 'node:test';
import { getMovementActionError } from './movement-api-errors';

test('preserves explicit movement action HTTP status', () => {
  const error = Object.assign(new Error('Dispatch is no longer active'), {
    status: 409,
    code: 'OUTBOUND_TRIP_NOT_IN_TRANSIT',
  });

  assert.equal(
    getMovementActionError(error, 'Failed to change destination').status,
    409,
  );
});

test('ignores invalid explicit HTTP status values', () => {
  const error = Object.assign(new Error('Unexpected movement failure'), {
    status: 200,
  });

  assert.equal(
    getMovementActionError(error, 'Failed to change destination').status,
    500,
  );
});
