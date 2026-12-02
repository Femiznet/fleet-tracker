import assert from 'node:assert/strict';
import test from 'node:test';
import { getDispatchMessageEditDisposition } from './message-edit-policy';

test('holds edits separately whenever a dispatch movement is linked', () => {
  assert.equal(
    getDispatchMessageEditDisposition('approved', 'movement-1'),
    'hold_for_review',
  );
  assert.equal(
    getDispatchMessageEditDisposition('pending', 'movement-1'),
    'hold_for_review',
  );
});

test('reopens rejected messages when their content is edited', () => {
  assert.equal(
    getDispatchMessageEditDisposition('rejected', null),
    'reopen_rejected',
  );
});

test('replaces and reprocesses edits without an existing movement', () => {
  assert.equal(
    getDispatchMessageEditDisposition('pending', null),
    'replace_and_reprocess',
  );
});
