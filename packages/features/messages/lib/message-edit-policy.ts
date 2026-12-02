export type DispatchMessageEditDisposition =
  'hold_for_review' | 'replace_and_reprocess' | 'reopen_rejected';

export function getDispatchMessageEditDisposition(
  reviewStatus: 'pending' | 'approved' | 'rejected' | undefined,
  movementId: string | null | undefined,
): DispatchMessageEditDisposition {
  if (movementId) return 'hold_for_review';
  if (reviewStatus === 'rejected') return 'reopen_rejected';
  return 'replace_and_reprocess';
}
