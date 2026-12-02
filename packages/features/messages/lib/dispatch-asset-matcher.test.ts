import assert from 'node:assert/strict';
import test from 'node:test';
import { matchDispatchAssetNumber } from './dispatch-asset-matcher';

test('matches asset numbers by case and surrounding whitespace only', () => {
  assert.deepEqual(
    matchDispatchAssetNumber(' truck-123 ', [
      { id: 'truck-id', number: 'TRUCK-123' },
      { id: 'other-id', number: 'TRUCK-124' },
    ]),
    { status: 'matched', id: 'truck-id' },
  );
});

test('does not choose between duplicate normalized asset numbers', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('SKD123', [
      { id: 'first', number: 'SKD123' },
      { id: 'second', number: ' skd123 ' },
    ]),
    { status: 'ambiguous' },
  );
});

test('does not use a partial asset-number match', () => {
  assert.deepEqual(
    matchDispatchAssetNumber('TRUCK-12', [
      { id: 'truck-id', number: 'TRUCK-123' },
    ]),
    { status: 'not_found' },
  );
});
