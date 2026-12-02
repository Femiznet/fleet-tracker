import assert from 'node:assert/strict';
import test from 'node:test';
import { getDispatchReviewBadge } from './review-status';

test('shows dispatch outcome instead of parse status after approval', () => {
  assert.equal(
    getDispatchReviewBadge({
      status: 'needs_review',
      reviewStatus: 'approved',
      hasPendingEdit: false,
    }),
    'dispatched',
  );
});

test('prioritizes an unresolved edit over the approved dispatch status', () => {
  assert.equal(
    getDispatchReviewBadge({
      status: 'needs_review',
      reviewStatus: 'approved',
      hasPendingEdit: true,
    }),
    'pending_edit',
  );
});

test('shows failed processing before pending review', () => {
  assert.equal(
    getDispatchReviewBadge({
      status: 'failed',
      reviewStatus: 'pending',
      hasPendingEdit: false,
    }),
    'failed',
  );
});
