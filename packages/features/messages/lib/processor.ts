import { and, asc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  customers,
  geofenceZones,
  messages,
  processedMessages,
  skids,
  trucks,
  type Message,
  type NewProcessedMessage,
  type ProcessedDispatchDetails,
} from '@fleet/database/schema';
import type { GreenApiParsedMessage } from './webhook-validator';
import {
  classifyIncomingMessageType,
  type DispatchParseOptions,
  type DispatchParseResult,
  parseDispatchDetails,
} from './dispatch-parser';
import {
  matchCustomerGeofence,
  type CustomerGeofenceCandidate,
} from './customer-geofence-matcher';
import { matchDispatchAssetNumber } from './dispatch-asset-matcher';
import {
  AUTOMATIC_DISPATCH_REVIEWER_ID,
  getAutomaticDispatchCandidate,
} from './automatic-dispatch';
import { getDispatchCoreWarnings } from './dispatch-readiness';
import { approveDispatchMessage } from './review-repository';
import { parseGreenApiMessage } from './webhook-validator';
import {
  createMessage,
  deleteMessage,
  editMessage,
  type MessageWriteResult,
} from './message-repository';
import type { AiDispatchParserResult } from './ai-dispatch-parser';
import { isUpdate, parseUpdate } from './update-parser';
import type { CustomerUpdateMessage } from '@fleet/database/schema';

type ProcessingOutcome = 'ok' | 'needs_review' | 'failed' | 'ignored';
const DISPATCH_PARSE_CONCURRENCY = 5;

interface DispatchCandidate {
  messageId: string;
  customerId: string;
  row: NewProcessedMessage;
  details: ProcessedDispatchDetails;
  autoDispatch: boolean;
  truckId: string | null;
  skidIdOut: string | null;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  operation: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        results[index] = await operation(items[index]);
      }
    }),
  );

  return results;
}

export type DispatchMessageParser = (
  text: string,
  options: DispatchParseOptions,
) =>
  | DispatchParseResult
  | AiDispatchParserResult
  | Promise<DispatchParseResult | AiDispatchParserResult>;

export type CustomerGeofenceLookup = (
  geofenceName: string,
) => Promise<{ id: string } | null>;

async function rowFromMessage(
  message: Message,
  parse: DispatchMessageParser,
  customerCandidates: CustomerGeofenceCandidate[],
): Promise<NewProcessedMessage | null> {
  try {
    const parsed = await parse(message.text, { receivedAt: message.createdAt });
    const hasProvenance = 'provenance' in parsed;
    const result = hasProvenance ? parsed.result : parsed;
    const customerMatch = result.data.customerName
      ? matchCustomerGeofence(result.data.customerName, customerCandidates)
      : { status: 'not_found' as const };
    const warnings = getDispatchCoreWarnings(
      result.data,
      customerMatch,
      result.warnings,
    );

    const customerResolution =
      customerMatch.status === 'matched'
        ? {
            status: customerMatch.status,
            matchType: customerMatch.matchType,
            customerId: customerMatch.candidate.customerId,
            customerName: customerMatch.candidate.customerName,
            geofenceName: customerMatch.candidate.geofenceName,
          }
        : customerMatch;
    if (hasProvenance) {
      const { provenance } = parsed;
      warnings.push(
        provenance.stage === 'ai_verified'
          ? `parser_ai_verified:${provenance.provider}/${provenance.model}`
          : `parser_regex_fallback:${provenance.fallbackReason}`,
      );
    }

    return {
      messageId: message.id,
      customerId: message.customerId,
      status: warnings.some((warning) => !warning.startsWith('parser_'))
        ? 'needs_review'
        : 'ok',
      warnings,
      data: { ...result.data, customerResolution },
    };
  } catch (error) {
    return {
      messageId: message.id,
      customerId: message.customerId,
      status: 'failed',
      warnings: [error instanceof Error ? error.message : String(error)],
      data: null,
    };
  }
}

async function saveProcessedMessages(rows: NewProcessedMessage[]) {
  if (rows.length === 0) return;

  await db
    .insert(processedMessages)
    .values(rows)
    .onConflictDoUpdate({
      target: processedMessages.messageId,
      set: {
        data: sql`excluded.data`,
        processedAt: sql`excluded.processed_at`,
        status: sql`excluded.status`,
        warnings: sql`excluded.warnings`,
      },
    });
}

async function markMessagesProcessed(messageIds: string[]) {
  for (let i = 0; i < messageIds.length; i += 1000) {
    await db
      .update(messages)
      .set({ isProcessed: true })
      .where(inArray(messages.id, messageIds.slice(i, i + 1000)));
  }
}

function normalizedAssetNumber(value: string) {
  return value.trim().toUpperCase();
}

async function resolveDispatchAssets(candidates: DispatchCandidate[]) {
  if (candidates.length === 0) return;

  const truckNumbers = [
    ...new Set(
      candidates.flatMap(({ details }) =>
        details.truckNumber ? [normalizedAssetNumber(details.truckNumber)] : [],
      ),
    ),
  ];
  const skidNumbers = [
    ...new Set(
      candidates.flatMap(({ details }) =>
        details.skidNumber ? [normalizedAssetNumber(details.skidNumber)] : [],
      ),
    ),
  ];
  const truckCondition = or(
    ...truckNumbers.flatMap((number) => [
      sql`UPPER(TRIM(${trucks.truckNum})) = ${number}`,
      sql`UPPER(TRIM(${trucks.slugNum})) = ${number}`,
    ]),
  );
  const skidCondition = or(
    ...skidNumbers.map(
      (number) => sql`UPPER(TRIM(${skids.skidNum})) = ${number}`,
    ),
  );
  const [truckRows, skidRows] = await Promise.all([
    truckCondition
      ? db
          .select({
            id: trucks.id,
            number: trucks.truckNum,
            slugNum: trucks.slugNum,
          })
          .from(trucks)
          .where(truckCondition)
      : Promise.resolve([]),
    skidCondition
      ? db
          .select({ id: skids.id, number: skids.skidNum })
          .from(skids)
          .where(skidCondition)
      : Promise.resolve([]),
  ]);
  const truckCandidates = truckRows.map(({ id, number, slugNum }) => ({
    id,
    number,
    aliases: slugNum ? [slugNum] : [],
  }));
  const skidCandidates = skidRows.map(({ id, number }) => ({ id, number }));

  for (const candidate of candidates) {
    const truckMatch = matchDispatchAssetNumber(
      candidate.details.truckNumber,
      truckCandidates,
    );
    const skidMatch = matchDispatchAssetNumber(
      candidate.details.skidNumber,
      skidCandidates,
    );
    const warnings: string[] = [];

    if (truckMatch.status !== 'matched') {
      warnings.push(`automatic_truck_${truckMatch.status}`);
    } else {
      candidate.truckId = truckMatch.id;
    }

    if (skidMatch.status !== 'matched') {
      warnings.push(`automatic_skid_${skidMatch.status}`);
    } else {
      candidate.skidIdOut = skidMatch.id;
    }

    if (warnings.length > 0) {
      candidate.row.status = 'needs_review';
      candidate.row.warnings = [...(candidate.row.warnings ?? []), ...warnings];
    } else if (!candidate.autoDispatch) {
      candidate.row.warnings = [
        ...(candidate.row.warnings ?? []),
        'ready_for_manual_dispatch',
      ];
    }
  }
}

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isDispatchValidationFailure(error: unknown): boolean {
  return ['P0001', '23502', '23503', '23505', '23514', '22P02'].includes(
    errorCode(error) ?? '',
  );
}

async function processParsedMessage(
  parsed: GreenApiParsedMessage,
  findCustomerByGeofenceName: CustomerGeofenceLookup,
): Promise<MessageWriteResult> {
  const customer = await findCustomerByGeofenceName(parsed.geofenceName);

  if (!customer) {
    return {
      success: false,
      message: `CUSTOMER_NOT_FOUND: ${parsed.geofenceName}`,
    };
  }

  const identity = {
    customerId: customer.id,
    messageId: parsed.messageId,
  };

  if (parsed.textMessage) {
    const messageType = classifyIncomingMessageType(parsed.textMessage);

    if (!messageType) {
      return { success: false, message: 'Not a dispatch-details message' };
    }

    const message = {
      ...identity,
      senderData: parsed.senderData,
      textMessage: parsed.textMessage,
      messageType,
    };

    if (parsed.action === 'create') return createMessage(message);
    if (parsed.action === 'edit') return editMessage(message);
  }

  return deleteMessage(identity);
}

export async function handleIncomingMessage(
  payload: unknown,
  findCustomerByGeofenceName: CustomerGeofenceLookup,
) {
  const parsed = parseGreenApiMessage(payload);
  if (parsed.status === 'invalid') return parsed;

  const result = await processParsedMessage(
    parsed.data,
    findCustomerByGeofenceName,
  );
  if (!result.success) {
    return { status: 'failed' as const, message: result.message };
  }

  return { status: 'processed' as const };
}

export async function processPendingMessages(
  limit = 500,
  parse: DispatchMessageParser = parseDispatchDetails,
) {
  const pending = await db
    .select()
    .from(messages)
    .where(eq(messages.isProcessed, false))
    .orderBy(asc(messages.createdAt))
    .limit(limit);

  if (pending.length === 0) {
    return { ok: 0, needs_review: 0, failed: 0, ignored: 0 };
  }

  const summary: Record<ProcessingOutcome, number> = {
    ok: 0,
    needs_review: 0,
    failed: 0,
    ignored: 0,
  };
  const rows: NewProcessedMessage[] = [];
  const skippedIds: string[] = [];
  const dispatchCandidates: DispatchCandidate[] = [];
  const hasPendingDispatches = pending.some(
    (message) => message.type === 'dispatch',
  );
  const customerCandidates: CustomerGeofenceCandidate[] = hasPendingDispatches
    ? await db
        .select({
          customerId: customers.id,
          customerName: customers.name,
          geofenceName: geofenceZones.geofenceName,
          whatsappDispatchMode: customers.whatsappDispatchMode,
        })
        .from(customers)
        .innerJoin(
          geofenceZones,
          sql`UPPER(TRIM(${customers.geofenceName})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
        )
        .where(
          and(
            eq(customers.isActive, true),
            eq(geofenceZones.type, 'customer'),
            isNotNull(geofenceZones.geofenceName),
          ),
        )
        .then((matches) =>
          matches.flatMap(({ geofenceName, ...candidate }) => {
            const canonicalName = geofenceName?.trim();
            return canonicalName
              ? [{ ...candidate, geofenceName: canonicalName }]
              : [];
          }),
        )
    : [];

  const dispatchMessages = pending.filter((message) => {
    if (message.type === 'dispatch') return true;
    return false;
  });

  const updateMessages = pending.filter((message) => {
    if (message.type === 'update') return true;
    return false;
  });

  for (const message of updateMessages) {
    try {
      if (!isUpdate(message.text)) {
        rows.push({
          messageId: message.id,
          customerId: message.customerId,
          status: 'failed',
          warnings: ['not_a_customer_update'],
          data: null,
        });
        skippedIds.push(message.id);
        continue;
      }

      const parsed = parseUpdate(message.text);
      const data: CustomerUpdateMessage = parsed.data;
      rows.push({
        messageId: message.id,
        customerId: message.customerId,
        status: parsed.status,
        warnings: parsed.warnings,
        data,
      });
    } catch (error) {
      rows.push({
        messageId: message.id,
        customerId: message.customerId,
        status: 'failed',
        warnings: [error instanceof Error ? error.message : String(error)],
        data: null,
      });
    }
  }

  for (const message of pending) {
    if (message.type !== 'dispatch' && message.type !== 'update') {
      skippedIds.push(message.id);
    }
  }
  const parsedRows = await mapWithConcurrency(
    dispatchMessages,
    DISPATCH_PARSE_CONCURRENCY,
    (message) => rowFromMessage(message, parse, customerCandidates),
  );

  for (const [index, message] of dispatchMessages.entries()) {
    const row = parsedRows[index];
    if (row) {
      rows.push(row);
      const details = row.data && 'truckNumber' in row.data ? row.data : null;
      const matchedCustomerId =
        details?.customerResolution?.status === 'matched'
          ? details.customerResolution.customerId
          : null;
      const matchedCustomer = matchedCustomerId
        ? customerCandidates.find(
            (candidate) => candidate.customerId === matchedCustomerId,
          )
        : undefined;

      if (details && row.status === 'ok' && matchedCustomer) {
        const automaticCustomer = getAutomaticDispatchCandidate(
          row.status,
          details.customerResolution,
          customerCandidates,
        );
        dispatchCandidates.push({
          messageId: message.id,
          customerId: matchedCustomer.customerId,
          row,
          details,
          autoDispatch: automaticCustomer !== undefined,
          truckId: null,
          skidIdOut: null,
        });
      }
    } else {
      skippedIds.push(message.id);
    }
  }

  await resolveDispatchAssets(dispatchCandidates);

  for (let i = 0; i < rows.length; i += 1000) {
    await saveProcessedMessages(rows.slice(i, i + 1000));
  }

  for (const candidate of dispatchCandidates) {
    if (
      !candidate.autoDispatch ||
      candidate.row.status !== 'ok' ||
      !candidate.truckId ||
      !candidate.skidIdOut
    ) {
      continue;
    }

    try {
      await approveDispatchMessage(
        {
          messageId: candidate.messageId,
          truckId: candidate.truckId,
          customerId: candidate.customerId,
          skidIdOut: candidate.skidIdOut,
          trackingMode: 'live',
        },
        AUTOMATIC_DISPATCH_REVIEWER_ID,
      );
    } catch (error) {
      if (errorCode(error) === 'DISPATCH_MESSAGE_ALREADY_REVIEWED') continue;
      if (!isDispatchValidationFailure(error)) throw error;

      const warnings = [
        ...(candidate.row.warnings ?? []),
        `automatic_dispatch_failed: ${errorMessage(error)}`,
      ];
      const [updated] = await db
        .update(processedMessages)
        .set({ status: 'needs_review', warnings })
        .where(
          and(
            eq(processedMessages.messageId, candidate.messageId),
            eq(processedMessages.reviewStatus, 'pending'),
          ),
        )
        .returning({ messageId: processedMessages.messageId });

      if (updated) {
        candidate.row.status = 'needs_review';
        candidate.row.warnings = warnings;
      }
    }
  }

  await markMessagesProcessed([
    ...rows.map((row) => row.messageId),
    ...skippedIds,
  ]);

  for (const row of rows) {
    summary[row.status]++;
  }
  summary.ignored = skippedIds.length;

  return summary;
}
