import { formatDbError } from '@fleet/database/errors';
import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  customers,
  geofenceZones,
  messages,
  movements,
  processedMessages,
  skids,
  trucks,
} from '@fleet/database/schema';
import { dispatchTimestampForReceivedDay } from './dispatch-timestamp';

export async function listDispatchMessagesForReview() {
  const [rows, truckRows, customerRows, skidRows] = await Promise.all([
    db
      .select({
        messageId: messages.id,
        sourceCustomerName: customers.name,
        senderData: messages.metadata,
        text: messages.text,
        receivedAt: messages.createdAt,
        status: processedMessages.status,
        warnings: processedMessages.warnings,
        data: processedMessages.data,
        reviewStatus: processedMessages.reviewStatus,
        movementId: processedMessages.movementId,
        reviewedAt: processedMessages.reviewedAt,
        rejectionReason: processedMessages.rejectionReason,
        pendingEdit: processedMessages.pendingEdit,
        pendingEditAt: processedMessages.pendingEditAt,
      })
      .from(processedMessages)
      .innerJoin(messages, eq(processedMessages.messageId, messages.id))
      .innerJoin(customers, eq(messages.customerId, customers.id))
      .where(eq(messages.type, 'dispatch'))
      .orderBy(desc(messages.createdAt), desc(processedMessages.processedAt)),
    db
      .select({ id: trucks.id, truckNum: trucks.truckNum })
      .from(trucks)
      .leftJoin(
        movements,
        and(
          eq(movements.truckId, trucks.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(and(ne(trucks.status, 'maintenance'), isNull(movements.id)))
      .orderBy(asc(trucks.truckNum)),
    db
      .select({
        id: customers.id,
        name: customers.name,
        geofenceName: customers.geofenceName,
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
      .orderBy(asc(customers.name)),
    db
      .select({ id: skids.id, skidNum: skids.skidNum })
      .from(skids)
      .innerJoin(
        geofenceZones,
        sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .where(
        and(
          ne(skids.status, 'maintenance'),
          ne(skids.status, 'in_transit'),
          eq(skids.state, 'loaded'),
          isNull(skids.customerId),
          eq(geofenceZones.type, 'plant'),
        ),
      )
      .orderBy(asc(skids.skidNum)),
  ]);

  return {
    messages: rows.map((row) => ({
      messageId: row.messageId,
      sourceCustomerName: row.sourceCustomerName,
      senderName: row.senderData.senderName,
      text: row.text,
      receivedAt: row.receivedAt?.toISOString() ?? null,
      status: row.status,
      warnings: row.warnings,
      data: row.data,
      reviewStatus: row.reviewStatus,
      movementId: row.movementId,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      rejectionReason: row.rejectionReason,
      pendingEditText: row.pendingEdit?.text ?? null,
      pendingEditAt: row.pendingEditAt?.toISOString() ?? null,
    })),
    options: {
      trucks: truckRows,
      customers: customerRows.flatMap(({ id, name, geofenceName }) =>
        geofenceName?.trim()
          ? [{ id, name, geofenceName: geofenceName.trim() }]
          : [],
      ),
      skids: skidRows,
    },
  };
}

export interface ApproveDispatchMessageInput {
  messageId: string;
  truckId: string;
  customerId: string;
  skidIdOut: string;
  trackingMode: 'live' | 'manual';
}

function isActionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number'
  );
}

export async function approveDispatchMessage(
  input: ApproveDispatchMessageInput,
  reviewerId: string,
): Promise<{ movementId: string; alreadyApproved: boolean }> {
  try {
    return await db.transaction(async (tx) => {
      const [message] = await tx
        .select({
          messageType: messages.type,
          receivedAt: messages.createdAt,
          data: processedMessages.data,
          reviewStatus: processedMessages.reviewStatus,
          movementId: processedMessages.movementId,
        })
        .from(processedMessages)
        .innerJoin(messages, eq(processedMessages.messageId, messages.id))
        .where(eq(processedMessages.messageId, input.messageId))
        .for('update');

      if (!message || message.messageType !== 'dispatch') {
        throw Object.assign(new Error('Dispatch message not found'), {
          status: 404,
          code: 'DISPATCH_MESSAGE_NOT_FOUND',
        });
      }

      if (message.reviewStatus === 'approved' && message.movementId) {
        return { movementId: message.movementId, alreadyApproved: true };
      }

      if (message.reviewStatus !== 'pending' || message.movementId) {
        throw Object.assign(
          new Error('This dispatch message has already been reviewed'),
          { status: 409, code: 'DISPATCH_MESSAGE_ALREADY_REVIEWED' },
        );
      }

      const details =
        message.data && 'truckNumber' in message.data ? message.data : null;
      const dispatchAt = details
        ? dispatchTimestampForReceivedDay(
            details.dateOut,
            details.timeOut,
            message.receivedAt,
          )
        : null;

      const result = await tx.execute<{ movement_id: string }>(sql`
        SELECT create_dispatch(
          ${input.truckId}::uuid,
          ${input.customerId}::uuid,
          ${input.skidIdOut}::uuid,
          ${null}::text,
          ${input.trackingMode}::tracking_mode
        ) AS movement_id
      `);
      const rows = Array.isArray(result) ? result : result.rows;
      const movementId = rows[0]?.movement_id;

      if (!movementId) {
        throw new Error('Failed to retrieve created movement ID');
      }

      if (dispatchAt) {
        await tx
          .update(movements)
          .set({ createdAt: dispatchAt })
          .where(eq(movements.id, movementId));
      }

      await tx
        .update(processedMessages)
        .set({
          reviewStatus: 'approved',
          movementId,
          reviewedAt: sql`now()`,
          reviewedBy: reviewerId,
          rejectionReason: null,
        })
        .where(eq(processedMessages.messageId, input.messageId));

      return { movementId, alreadyApproved: false };
    });
  } catch (error) {
    if (isActionError(error)) throw error;
    const formatted = formatDbError(error);
    throw Object.assign(new Error(formatted.message), {
      ...(formatted.code ? { code: formatted.code } : {}),
    });
  }
}

export async function rejectDispatchMessage(
  messageId: string,
  reason: string,
  reviewerId: string,
): Promise<{ alreadyRejected: boolean }> {
  try {
    return await db.transaction(async (tx) => {
      const [message] = await tx
        .select({
          messageType: messages.type,
          reviewStatus: processedMessages.reviewStatus,
          movementId: processedMessages.movementId,
        })
        .from(processedMessages)
        .innerJoin(messages, eq(processedMessages.messageId, messages.id))
        .where(eq(processedMessages.messageId, messageId))
        .for('update');

      if (!message || message.messageType !== 'dispatch') {
        throw Object.assign(new Error('Dispatch message not found'), {
          status: 404,
          code: 'DISPATCH_MESSAGE_NOT_FOUND',
        });
      }

      if (message.reviewStatus === 'rejected') {
        return { alreadyRejected: true };
      }

      if (message.reviewStatus !== 'pending' || message.movementId) {
        throw Object.assign(
          new Error('This dispatch message has already been reviewed'),
          { status: 409, code: 'DISPATCH_MESSAGE_ALREADY_REVIEWED' },
        );
      }

      await tx
        .update(processedMessages)
        .set({
          reviewStatus: 'rejected',
          reviewedAt: sql`now()`,
          reviewedBy: reviewerId,
          rejectionReason: reason,
        })
        .where(eq(processedMessages.messageId, messageId));

      return { alreadyRejected: false };
    });
  } catch (error) {
    if (isActionError(error)) throw error;
    const formatted = formatDbError(error);
    throw Object.assign(new Error(formatted.message), {
      ...(formatted.code ? { code: formatted.code } : {}),
    });
  }
}
