type DispatchReviewState = {
  status: 'ok' | 'needs_review' | 'failed';
  reviewStatus: 'pending' | 'approved' | 'rejected';
  hasPendingEdit: boolean;
};

export type DispatchReviewBadge =
  | 'needs_review'
  | 'pending_edit'
  | 'dispatched'
  | 'rejected'
  | 'failed'
  | 'parsed';

export function getDispatchReviewBadge({
  status,
  reviewStatus,
  hasPendingEdit,
}: DispatchReviewState): DispatchReviewBadge {
  if (hasPendingEdit) return 'pending_edit';
  if (reviewStatus === 'approved') return 'dispatched';
  if (reviewStatus === 'rejected') return 'rejected';
  if (status === 'failed') return 'failed';
  if (reviewStatus === 'pending') return 'needs_review';
  return 'parsed';
}
