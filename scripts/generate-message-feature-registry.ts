import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isFeatureAvailable } from './feature-registry';

const root = process.cwd();
const outputPath = resolve(root, 'src', 'generated', 'messages-feature.ts');

const sharedExports = `import type { CustomerUpdateMessage } from '@fleet/database/schema';

export type IncomingMessageResult =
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

export interface AiUpdateProviderConfiguration {
  provider: string;
  model: string;
  endpointUrl: string;
  apiKey: string;
}

export interface AiDispatchProviderConfiguration {
  provider: string;
  model: string;
  endpointUrl: string;
  apiKey: string;
}

export interface AiUpdateParserDependencies {
  providers: readonly AiUpdateProviderConfiguration[];
  requestEndpoint: (
    endpointUrl: string,
    init: RequestInit
  ) => Promise<Response>;
}

export interface AiUpdateParserResult {
  result: {
    status: 'ok' | 'needs_review';
    data: CustomerUpdateMessage;
    warnings: string[];
  };
  provenance: {
    stage: 'ai_verified' | 'regex_fallback';
    provider?: string;
    model?: string;
    fallbackReason?: string;
  };
}

`;

const featureAvailable = isFeatureAvailable('messages');

const featureExports = featureAvailable
  ? `import { findCustomerByGeofenceName } from './customers-feature';
import { processPendingMessagesWithAi } from '../lib/messages/process-dispatch-messages';
import {
  approveDispatchMessage as approveInstalledDispatchMessage,
  deleteAllDispatchMessages as deleteAllInstalledDispatchMessages,
  deleteDispatchMessage as deleteInstalledDispatchMessage,
  handleIncomingMessage as handleInstalledMessages,
  listDispatchMessagesForReview as listInstalledDispatchMessagesForReview,
  matchDispatchAssetNumber as matchInstalledDispatchAssetNumber,
  parseUpdateWithAiPrimary as parseInstalledUpdateWithAiPrimary,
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
  return processPendingMessagesWithAi();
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

export function deleteDispatchMessage(messageId: string) {
  return deleteInstalledDispatchMessage(messageId);
}

export function deleteAllDispatchMessages() {
  return deleteAllInstalledDispatchMessages();
}

export function resolveDispatchMessageEdit(
  input: ResolveDispatchMessageEditInput,
  reviewerId: string
) {
  return resolveInstalledDispatchMessageEdit(input, reviewerId);
}

export function parseUpdateWithAiPrimary(
  rawText: string,
  dependencies: AiUpdateParserDependencies,
  messageTimestamp?: string
): Promise<AiUpdateParserResult> {
  return parseInstalledUpdateWithAiPrimary(
    rawText,
    dependencies,
    messageTimestamp
  );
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

export async function deleteDispatchMessage(
  _messageId: string
): Promise<{ deleted: boolean }> {
  throw new Error('The messages feature is not installed');
}

export async function deleteAllDispatchMessages(): Promise<{
  deletedCount: number;
}> {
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

export async function parseUpdateWithAiPrimary(
  _rawText: string,
  _dependencies: AiUpdateParserDependencies,
  _messageTimestamp?: string
): Promise<AiUpdateParserResult> {
  throw new Error('The messages feature is not installed');
}
`;

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${sharedExports}${featureExports}`);
