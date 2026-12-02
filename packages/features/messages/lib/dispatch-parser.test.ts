import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyIncomingMessageType } from './dispatch-parser';

test('classifies dispatch details regardless of label casing', () => {
  assert.equal(
    classifyIncomingMessageType(
      'DISPATCH DETAILS\nTruck Number: T123\nSkid Number: 456',
    ),
    'dispatch',
  );
});

test('does not classify update messages or unrelated text as dispatches', () => {
  assert.equal(
    classifyIncomingMessageType(
      'Pressure: 10\nFlow Rate: 20\nTotal Flow: 100',
    ),
    null,
  );
  assert.equal(classifyIncomingMessageType('Truck Number: T123'), null);
});
