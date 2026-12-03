import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isFeatureAvailable } from './feature-registry';

const root = process.cwd();
const outputPath = resolve(root, 'src', 'generated', 'messages-feature.ts');

const sharedExports = `export type IncomingMessageResult =
  | { status: 'invalid'; reason: string; error: unknown }
  | { status: 'failed'; message: string }
  | { status: 'processed' }
  | { status: 'unavailable' };

export interface ApproveDispatchMessageInput {
  messageId: string;
  truckId: string;
  customerId: string;
  skidIdOut: string;
  trackingMode: 'live' | 'manual';
}

export interface DispatchMessageReviewFilters {
  query: string;
  customerId?: string;
  status:
    | 'all'
    | 'needs_review'
    | 'pending_edit'
    | 'dispatched'
    | 'rejected'
    | 'failed';
  timeRange: 'all' | '24h' | '7d' | '30d';
  page: number;
}

export interface DispatchAssetCandidate {
  id: string;
  number: string;
  aliases?: string[];
}

export type DispatchAssetMatch =
  | { status: 'matched'; id: string }
  | { status: 'not_found' | 'ambiguous' };

export type ResolveDispatchMessageEditInput =
  | {
      messageId: string;
      decision: 'apply_destination';
      customerId: string;
    }
  | { messageId: string; decision: 'reject'; reason: string };

`;

const featureAvailable = isFeatureAvailable('messages');

const featureExports = featureAvailable
  ? `import { findCustomerByGeofenceName } from './customers-feature';
import {
  approveDispatchMessage as approveInstalledDispatchMessage,
  handleIncomingMessage as handleInstalledMessages,
  listDispatchMessagesForReview as listInstalledDispatchMessagesForReview,
  matchDispatchAssetNumber as matchInstalledDispatchAssetNumber,
  processPendingMessages as processInstalledMessages,
  rejectDispatchMessage as rejectInstalledDispatchMessage,
  resolveDispatchMessageEdit as resolveInstalledDispatchMessageEdit,
} from '../../packages/features/messages/index';

export const messagesFeatureAvailable: boolean = true;

export async function handleIncomingMessage(
  payload: unknown
): Promise<IncomingMessageResult> {
  return handleInstalledMessages(payload, findCustomerByGeofenceName);
}

export function processPendingMessages() {
  return processInstalledMessages();
}

export function listDispatchMessagesForReview(
  filters: DispatchMessageReviewFilters
) {
  return listInstalledDispatchMessagesForReview(filters);
}

export function matchDispatchAssetNumber(
  input: string | null,
  candidates: DispatchAssetCandidate[]
): DispatchAssetMatch {
  return matchInstalledDispatchAssetNumber(input, candidates);
}

export function approveDispatchMessage(
  input: ApproveDispatchMessageInput,
  reviewerId: string
) {
  return approveInstalledDispatchMessage(input, reviewerId);
}

export function rejectDispatchMessage(
  messageId: string,
  reason: string,
  reviewerId: string
) {
  return rejectInstalledDispatchMessage(messageId, reason, reviewerId);
}

export function resolveDispatchMessageEdit(
  input: ResolveDispatchMessageEditInput,
  reviewerId: string
) {
  return resolveInstalledDispatchMessageEdit(input, reviewerId);
}
`
  : `export const messagesFeatureAvailable: boolean = false;

export async function handleIncomingMessage(
  _payload: unknown
): Promise<IncomingMessageResult> {
  return { status: 'unavailable' };
}

export async function processPendingMessages(): Promise<never> {
  throw new Error('The messages feature is not installed');
}

export async function listDispatchMessagesForReview(
  _filters: DispatchMessageReviewFilters
): Promise<never> {
  throw new Error('The messages feature is not installed');
}

export function matchDispatchAssetNumber(
  _input: string | null,
  _candidates: DispatchAssetCandidate[]
): DispatchAssetMatch {
  return { status: 'not_found' };
}

export async function approveDispatchMessage(
  _input: ApproveDispatchMessageInput,
  _reviewerId: string
): Promise<{ movementId: string; alreadyApproved: boolean }> {
  throw new Error('The messages feature is not installed');
}

export async function rejectDispatchMessage(
  _messageId: string,
  _reason: string,
  _reviewerId: string
): Promise<{ alreadyRejected: boolean }> {
  throw new Error('The messages feature is not installed');
}

export async function resolveDispatchMessageEdit(
  _input: ResolveDispatchMessageEditInput,
  _reviewerId: string
): Promise<{
  movementId: string;
  decision: 'accepted_destination_change' | 'rejected';
  destination: string | null;
}> {
  throw new Error('The messages feature is not installed');
}
`;

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${sharedExports}${featureExports}`);
