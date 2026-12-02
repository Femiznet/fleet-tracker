import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  customers,
  geofenceZones,
  messages,
  processedMessages,
  type Message,
  type NewProcessedMessage,
} from '@fleet/database/schema';
import type { GreenApiParsedMessage } from './webhook-validator';
import {
  classifyIncomingMessageType,
  parseDispatchDetails,
} from './dispatch-parser';
import {
  matchCustomerGeofence,
  type CustomerGeofenceCandidate,
} from './customer-geofence-matcher';
import { parseGreenApiMessage } from './webhook-validator';
import {
  createMessage,
  deleteMessage,
  editMessage,
  type MessageWriteResult,
} from './message-repository';

type ProcessingOutcome = 'ok' | 'needs_review' | 'failed' | 'ignored';
export type CustomerGeofenceLookup = (
  geofenceName: string,
) => Promise<{ id: string } | null>;

function rowFromMessage(
  message: Message,
  parse: typeof parseDispatchDetails,
  customerCandidates: CustomerGeofenceCandidate[],
): NewProcessedMessage | null {
  try {
    const result = parse(message.text, { receivedAt: message.createdAt });
    const customerMatch = result.data.customerName
      ? matchCustomerGeofence(result.data.customerName, customerCandidates)
      : { status: 'not_found' as const };
    const warnings = [...result.warnings];

    if (customerMatch.status === 'not_found' && result.data.customerName) {
      warnings.push('customer_geofence_not_found');
    } else if (customerMatch.status === 'ambiguous') {
      warnings.push('ambiguous_customer_geofence');
    }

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
    const needsReview = result.status === 'needs_review' || warnings.length > 0;

    return {
      messageId: message.id,
      customerId: message.customerId,
      status: needsReview ? 'needs_review' : 'ok',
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

  const messageIds = rows.map((row) => row.messageId);

  await db.transaction(async (tx) => {
    await tx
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
      })
      .returning({ data: processedMessages.data });

    await tx
      .update(messages)
      .set({ isProcessed: true })
      .where(inArray(messages.id, messageIds));
  });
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

export async function processPendingMessages() {
  const pending = await db
    .select()
    .from(messages)
    .where(eq(messages.isProcessed, false))
    .orderBy(asc(messages.createdAt));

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
  const hasPendingDispatches = pending.some(
    (message) => message.type === 'dispatch',
  );
  const customerCandidates: CustomerGeofenceCandidate[] = hasPendingDispatches
    ? await db
        .select({
          customerId: customers.id,
          customerName: customers.name,
          geofenceName: geofenceZones.geofenceName,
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

  for (const message of pending) {
    const parse = message.type === 'dispatch' ? parseDispatchDetails : null;

    if (!parse) {
      summary.ignored++;
      skippedIds.push(message.id);
      continue;
    }

    const row = rowFromMessage(message, parse, customerCandidates);
    if (row) {
      rows.push(row);
      summary[row.status]++;
    } else {
      summary.ignored++;
      skippedIds.push(message.id);
    }
  }

  for (let i = 0; i < rows.length; i += 1000) {
    await saveProcessedMessages(rows.slice(i, i + 1000));
  }

  for (let i = 0; i < skippedIds.length; i += 1000) {
    await db
      .update(messages)
      .set({ isProcessed: true })
      .where(inArray(messages.id, skippedIds.slice(i, i + 1000)));
  }

  return summary;
}
