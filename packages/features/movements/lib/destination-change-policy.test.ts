import assert from 'node:assert/strict';
import test from 'node:test';
import { getDispatchDestinationChangePolicy } from './destination-change-policy';

test('allows destination changes only for active dispatches with outbound trips in transit', () => {
  assert.deepEqual(
    getDispatchDestinationChangePolicy('dispatch', 'in_progress', 'in_transit'),
    { allowed: true },
  );
});

test('blocks non-dispatch or inactive movements', () => {
  assert.deepEqual(
    getDispatchDestinationChangePolicy('pickup', 'in_progress', 'in_transit'),
    { allowed: false, reason: 'dispatch_not_active' },
  );
  assert.deepEqual(
    getDispatchDestinationChangePolicy('dispatch', 'completed', 'in_transit'),
    { allowed: false, reason: 'dispatch_not_active' },
  );
});

test('blocks dispatches without an outbound trip in transit', () => {
  assert.deepEqual(
    getDispatchDestinationChangePolicy('dispatch', 'in_progress', 'arrived'),
    { allowed: false, reason: 'outbound_not_in_transit' },
  );
  assert.deepEqual(
    getDispatchDestinationChangePolicy('dispatch', 'in_progress', undefined),
    { allowed: false, reason: 'outbound_not_in_transit' },
  );
});
