import assert from 'node:assert/strict';
import test from 'node:test';
import { moveAiConfigurationToPriority } from '../queries';

test('moves a configuration to the requested priority position', () => {
  const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];

  assert.deepEqual(moveAiConfigurationToPriority(rows, 3, 1), [
    { id: 3 },
    { id: 1 },
    { id: 2 },
  ]);
  assert.deepEqual(moveAiConfigurationToPriority(rows, 1, 2), [
    { id: 2 },
    { id: 1 },
    { id: 3 },
  ]);
  assert.deepEqual(moveAiConfigurationToPriority(rows, 1, 20), [
    { id: 2 },
    { id: 3 },
    { id: 1 },
  ]);
  assert.equal(moveAiConfigurationToPriority(rows, 4, 1), null);
});
