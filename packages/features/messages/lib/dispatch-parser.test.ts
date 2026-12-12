import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDispatchDetails } from './dispatch-parser';
import { classifyIncomingMessageType } from './processor';

const dispatchMessage = (dateOut: string) =>
  `Dispatch Details
Truck Number: T123
Skid Number: SKD123
Driver Name: Test Driver
Customer: Sumal
Date Out: ${dateOut}
Time Out: 9:56Pm`;

test('classifies dispatch details regardless of label casing', () => {
  assert.equal(
    classifyIncomingMessageType(
      'DISPATCH DETAILS\nTruck Number: T123\nSkid Number: 456',
    ),
    'dispatch',
  );
});

test('classifies update messages separately from dispatches', () => {
  assert.equal(
    classifyIncomingMessageType('Pressure: 10\nFlow Rate: 20\nTotal Flow: 100'),
    'update',
  );
  assert.equal(classifyIncomingMessageType('Truck Number: T123'), null);
});

test('classifies common station update label variants', () => {
  const updates = [
    'Running Pressure:::::196.2bar\nBase Volume:23478010\nBASE FLOW:1517.55',
    'Skid Pressures:150bar\nFlow Rate:514cm/h\nTotal Flow:3922256.3scm',
    'Inlet Pressure:63.2Bar\nFlow rate:106.16 SCM/H\nTotal Flow:4425455.50SCM',
    'Skid Pressure:94.8bar\nFlowrate:73.960scm/h\nTotal Flow:1239249.003scm',
  ];

  for (const message of updates) {
    assert.equal(classifyIncomingMessageType(message), 'update');
  }
});

test('accepts a bare numeric truck number for automatic asset matching', () => {
  const result = parseDispatchDetails(`Dispatch Details
Truck Number: 32866
Skid Number: SKD123
Driver Name: Test Driver
Customer: Sumal`);

  assert.equal(result.status, 'ok');
  assert.equal(result.data.truckNumber, '32866');
});

test('keeps dispatch date and time when the date matches the received Lagos day', () => {
  const result = parseDispatchDetails(dispatchMessage('02/12/2026'), {
    receivedAt: new Date('2026-12-01T23:30:00.000Z'),
  });

  assert.equal(result.status, 'ok');
  assert.equal(result.data.dateOut, '2026-12-02');
  assert.equal(result.data.timeOut, '21:56');
});

test('ignores dispatch date and time when the date differs from the received day', () => {
  const result = parseDispatchDetails(dispatchMessage('01/12/2026'), {
    receivedAt: new Date('2026-12-02T10:00:00.000Z'),
  });

  assert.equal(result.status, 'ok');
  assert.equal(result.data.dateOut, null);
  assert.equal(result.data.timeOut, null);
  assert.deepEqual(result.warnings, []);
});

test('ignores dispatch date and time when the received timestamp is unavailable', () => {
  const result = parseDispatchDetails(dispatchMessage('02/12/2026'));

  assert.equal(result.status, 'ok');
  assert.equal(result.data.dateOut, null);
  assert.equal(result.data.timeOut, null);
  assert.deepEqual(result.warnings, []);
});

test('allows dispatch date and time labels to be omitted', () => {
  const result = parseDispatchDetails(
    `Dispatch Details
Truck Number: T123
Skid Number: SKD123
Driver Name: Test Driver
Customer: Sumal`,
    {
      receivedAt: new Date('2026-12-02T10:00:00.000Z'),
    },
  );

  assert.equal(result.status, 'ok');
  assert.equal(result.data.dateOut, null);
  assert.equal(result.data.timeOut, null);
  assert.deepEqual(result.warnings, []);
});
