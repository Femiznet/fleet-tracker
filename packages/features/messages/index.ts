export { handleIncomingMessage, processPendingMessages } from './lib/processor';
export type { CustomerGeofenceLookup } from './lib/processor';
export {
  approveDispatchMessage,
  listDispatchMessagesForReview,
  rejectDispatchMessage,
  resolveDispatchMessageEdit,
} from './lib/review-repository';
export { matchDispatchAssetNumber } from './lib/dispatch-asset-matcher';
export type {
  ApproveDispatchMessageInput,
  ResolveDispatchMessageEditInput,
} from './lib/review-repository';
export type {
  DispatchAssetCandidate,
  DispatchAssetMatch,
} from './lib/dispatch-asset-matcher';
