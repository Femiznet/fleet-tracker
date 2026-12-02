import assert from 'node:assert/strict';
import test from 'node:test';
import { dispatchTimestampForReceivedDay } from './dispatch-timestamp';

test('converts a same-day Lagos dispatch time to its correct instant', () => {
  const dispatchAt = dispatchTimestampForReceivedDay(
    '2026-12-02',
    '21:56',
    new Date('2026-12-02T13:54:07.669Z'),
  );

  assert.equal(dispatchAt?.toISOString(), '2026-12-02T20:56:00.000Z');
});

test('does not use a dispatch time from a different received day', () => {
  assert.equal(
    dispatchTimestampForReceivedDay(
      '2026-12-01',
      '21:56',
      new Date('2026-12-02T13:54:07.669Z'),
    ),
    null,
  );
});
