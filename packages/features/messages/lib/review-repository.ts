import { formatDbError } from '@fleet/database/errors';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { db, type DbTransaction } from '@fleet/database';
import { changeDispatchDestinationInTransaction } from '@fleet/movements';
import {
  customers,
  dispatchCreatedNotifications,
  geofenceZones,
  messages,
  movements,
  processedMessages,
  skids,
  trucks,
  type DispatchMessageEditDecision,
  type ProcessedDispatchDetails,
} from '@fleet/database/schema';
import { dispatchTimestampForReceivedDay } from './dispatch-timestamp';
import { matchCustomerGeofence } from './customer-geofence-matcher';
import { matchDispatchAssetNumber } from './dispatch-asset-matcher';
import { AUTOMATIC_DISPATCH_REVIEWER_ID } from './automatic-dispatch';
import { parseDispatchDetails } from './dispatch-parser';
import { classifyIncomingMessageType } from './processor';

type MessageReviewFilterStatus =
  | 'all'
  | 'needs_review'
  | 'pending_edit'
  | 'dispatched'
  | 'rejected'
  | 'failed';

type MessageReviewTimeRange = 'all' | '24h' | '7d' | '30d';

type MessageReviewFilters = {
  query: string;
  customerId?: string;
  status: MessageReviewFilterStatus;
  timeRange: MessageReviewTimeRange;
  page: number;
};

const MESSAGE_REVIEW_PAGE_SIZE = 25;

function getMessageReviewConditions(
  filters: MessageReviewFilters,
  includeStatus = true,
) {
  const conditions = [eq(messages.type, 'dispatch')];

  if (filters.customerId) {
    conditions.push(eq(messages.customerId, filters.customerId));
  }

  const timeRangeInHours = {
    '24h': 24,
    '7d': 24 * 7,
    '30d': 24 * 30,
  } as const;
  if (filters.timeRange !== 'all') {
    conditions.push(
      gte(
        messages.createdAt,
        new Date(
          Date.now() - timeRangeInHours[filters.timeRange] * 60 * 60 * 1000,
        ),
      ),
    );
  }

  if (filters.query) {
    const pattern = `%${filters.query}%`;
    const searchCondition = or(
      ilike(customers.name, pattern),
      ilike(customers.geofenceName, pattern),
      ilike(messages.text, pattern),
      sql`COALESCE(${messages.metadata}->>'senderName', '') ILIKE ${pattern}`,
      sql`COALESCE(${processedMessages.data}->>'truckNumber', '') ILIKE ${pattern}`,
      sql`COALESCE(${processedMessages.data}->>'skidNumber', '') ILIKE ${pattern}`,
      sql`COALESCE(${processedMessages.data}->>'customerName', '') ILIKE ${pattern}`,
      sql`COALESCE(${processedMessages.pendingEdit}->>'text', '') ILIKE ${pattern}`,
    );
    if (searchCondition) conditions.push(searchCondition);
  }

  if (!includeStatus) return and(...conditions);

  switch (filters.status) {
    case 'needs_review':
      conditions.push(
        eq(processedMessages.reviewStatus, 'pending'),
        isNull(processedMessages.pendingEdit),
        ne(processedMessages.status, 'failed'),
      );
      break;
    case 'pending_edit':
      conditions.push(isNotNull(processedMessages.pendingEdit));
      break;
    case 'dispatched':
      conditions.push(eq(processedMessages.reviewStatus, 'approved'));
      break;
    case 'rejected':
      conditions.push(eq(processedMessages.reviewStatus, 'rejected'));
      break;
    case 'failed':
      conditions.push(eq(processedMessages.status, 'failed'));
      break;
    case 'all':
      break;
  }

  return and(...conditions);
}

export async function listDispatchMessagesForReview(
  filters: MessageReviewFilters,
) {
  const where = getMessageReviewConditions(filters);
  const countWhere = getMessageReviewConditions(filters, false);
  const [
    countRows,
    matchingCountRows,
    truckRows,
    customerRows,
    skidRows,
    filterCustomerRows,
  ] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)::int`,
        needsReview: sql<number>`count(*) FILTER (
          WHERE ${processedMessages.reviewStatus} = 'pending'
            AND ${processedMessages.pendingEdit} IS NULL
            AND ${processedMessages.status} <> 'failed'
        )::int`,
        pendingEdits: sql<number>`count(*) FILTER (
          WHERE ${processedMessages.pendingEdit} IS NOT NULL
        )::int`,
        dispatched: sql<number>`count(*) FILTER (
          WHERE ${processedMessages.reviewStatus} = 'approved'
        )::int`,
        rejected: sql<number>`count(*) FILTER (
          WHERE ${processedMessages.reviewStatus} = 'rejected'
        )::int`,
        failed: sql<number>`count(*) FILTER (
          WHERE ${processedMessages.status} = 'failed'
        )::int`,
      })
      .from(processedMessages)
      .innerJoin(messages, eq(processedMessages.messageId, messages.id))
      .innerJoin(customers, eq(messages.customerId, customers.id))
      .where(countWhere),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(processedMessages)
      .innerJoin(messages, eq(processedMessages.messageId, messages.id))
      .innerJoin(customers, eq(messages.customerId, customers.id))
      .where(where),
    db
      .select({
        id: trucks.id,
        truckNum: trucks.truckNum,
        slugNum: trucks.slugNum,
      })
      .from(trucks)
      .leftJoin(
        movements,
        and(
          eq(movements.truckId, trucks.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(
        and(ne(trucks.operationalState, 'maintenance'), isNull(movements.id)),
      )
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
          or(
            eq(skids.locationVerificationStatus, 'in_plant'),
            isNull(skids.locationVerificationStatus),
          ),
        ),
      )
      .orderBy(asc(skids.skidNum)),
    db
      .select({ id: customers.id, name: customers.name })
      .from(customers)
      .innerJoin(messages, eq(messages.customerId, customers.id))
      .where(eq(messages.type, 'dispatch'))
      .groupBy(customers.id, customers.name)
      .orderBy(asc(customers.name)),
  ]);
  const totalCount = matchingCountRows[0]?.total ?? 0;
  const totalPages = Math.max(
    1,
    Math.ceil(totalCount / MESSAGE_REVIEW_PAGE_SIZE),
  );
  const page = Math.min(filters.page, totalPages);
  const rows = await db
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
      editDecisionHistory: processedMessages.editDecisionHistory,
    })
    .from(processedMessages)
    .innerJoin(messages, eq(processedMessages.messageId, messages.id))
    .innerJoin(customers, eq(messages.customerId, customers.id))
    .where(where)
    .orderBy(
      sql`COALESCE(${processedMessages.pendingEditAt}, ${messages.createdAt}) DESC`,
      desc(processedMessages.processedAt),
    )
    .limit(MESSAGE_REVIEW_PAGE_SIZE)
    .offset((page - 1) * MESSAGE_REVIEW_PAGE_SIZE);
  const uniqueCustomerRows = Array.from(
    new Map(customerRows.map((customer) => [customer.id, customer])).values(),
  );
  const customerCandidates = uniqueCustomerRows.flatMap(
    ({ id, name, geofenceName }) =>
      geofenceName?.trim()
        ? [
            {
              customerId: id,
              customerName: name,
              geofenceName: geofenceName.trim(),
            },
          ]
        : [],
  );

  return {
    messages: rows.map((row) => {
      const parsedEdit = row.pendingEdit
        ? parseDispatchDetails(row.pendingEdit.text, {
            receivedAt: row.pendingEditAt,
          })
        : null;
      const editCustomerMatch = parsedEdit?.data.customerName
        ? matchCustomerGeofence(
            parsedEdit.data.customerName,
            customerCandidates,
          )
        : undefined;

      return {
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
        pendingEditData: parsedEdit?.data ?? null,
        pendingEditCustomerId:
          editCustomerMatch?.status === 'matched'
            ? editCustomerMatch.candidate.customerId
            : '',
        editDecisionHistory: row.editDecisionHistory,
      };
    }),
    counts: {
      all: countRows[0]?.total ?? 0,
      needsReview: countRows[0]?.needsReview ?? 0,
      pendingEdits: countRows[0]?.pendingEdits ?? 0,
      dispatched: countRows[0]?.dispatched ?? 0,
      rejected: countRows[0]?.rejected ?? 0,
      failed: countRows[0]?.failed ?? 0,
    },
    pagination: {
      page,
      pageSize: MESSAGE_REVIEW_PAGE_SIZE,
      totalCount,
      totalPages,
    },
    options: {
      trucks: truckRows,
      customersForFilter: filterCustomerRows,
      customers: uniqueCustomerRows.flatMap(({ id, name, geofenceName }) =>
        geofenceName?.trim()
          ? [{ id, name, geofenceName: geofenceName.trim() }]
          : [],
      ),
      skids: skidRows,
    },
  };
}

export async function deleteDispatchMessage(
  messageId: string,
): Promise<{ deleted: boolean }> {
  const deletedMessages = await db
    .delete(messages)
    .where(and(eq(messages.id, messageId), eq(messages.type, 'dispatch')))
    .returning({ id: messages.id });

  return { deleted: deletedMessages.length > 0 };
}

export async function deleteAllDispatchMessages(): Promise<{
  deletedCount: number;
}> {
  const result = await db.execute<{ deleted_count: number }>(sql`
    WITH deleted_messages AS (
      DELETE FROM ${messages}
      WHERE ${messages.type} = 'dispatch'
      RETURNING 1
    )
    SELECT COUNT(*)::int AS deleted_count FROM deleted_messages
  `);
  const rows = Array.isArray(result) ? result : result.rows;

  return { deletedCount: rows[0]?.deleted_count ?? 0 };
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

function dispatchEditError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { status, code });
}

function getEditDecisionHistory(
  history: DispatchMessageEditDecision[],
  decision: DispatchMessageEditDecision,
) {
  return [...history, decision];
}

async function findDispatchCustomerCandidates(tx: DbTransaction) {
  const rows = await tx
    .select({
      customerId: customers.id,
      customerName: customers.name,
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
        sql`TRIM(${geofenceZones.geofenceName}) <> ''`,
      ),
    );

  const candidates = rows.flatMap((row) =>
    row.geofenceName?.trim()
      ? [{ ...row, geofenceName: row.geofenceName.trim() }]
      : [],
  );
  return Array.from(
    new Map(
      candidates.map((candidate) => [candidate.customerId, candidate]),
    ).values(),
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

      if (reviewerId === AUTOMATIC_DISPATCH_REVIEWER_ID) {
        await tx
          .insert(dispatchCreatedNotifications)
          .values({ messageId: input.messageId, movementId });
      }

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

export type ResolveDispatchMessageEditInput =
  | {
      messageId: string;
      decision: 'apply_destination';
      customerId: string;
    }
  | { messageId: string; decision: 'reject'; reason: string };

export async function resolveDispatchMessageEdit(
  input: ResolveDispatchMessageEditInput,
  reviewerId: string,
): Promise<{
  movementId: string;
  decision: 'accepted_destination_change' | 'rejected';
  destination: string | null;
}> {
  try {
    return await db.transaction(async (tx) => {
      const [message] = await tx
        .select({
          messageType: messages.type,
          text: messages.text,
          pendingEdit: processedMessages.pendingEdit,
          pendingEditAt: processedMessages.pendingEditAt,
          reviewStatus: processedMessages.reviewStatus,
          movementId: processedMessages.movementId,
          editDecisionHistory: processedMessages.editDecisionHistory,
          data: processedMessages.data,
        })
        .from(processedMessages)
        .innerJoin(messages, eq(processedMessages.messageId, messages.id))
        .where(eq(processedMessages.messageId, input.messageId))
        .for('update');

      if (!message || message.messageType !== 'dispatch') {
        throw dispatchEditError(
          'Dispatch message not found',
          404,
          'DISPATCH_MESSAGE_NOT_FOUND',
        );
      }

      if (message.reviewStatus !== 'approved' || !message.movementId) {
        throw dispatchEditError(
          'Only a message linked to an approved dispatch can resolve an edit',
          409,
          'DISPATCH_MESSAGE_NOT_APPROVED',
        );
      }
      const movementId = message.movementId;

      if (!message.pendingEdit || !message.pendingEditAt) {
        throw dispatchEditError(
          'There is no pending edit for this dispatch message',
          409,
          'DISPATCH_MESSAGE_EDIT_NOT_PENDING',
        );
      }

      const now = new Date().toISOString();
      const existingHistory = message.editDecisionHistory ?? [];
      const [linkedMovement] = await tx
        .select({ customerId: movements.customerId })
        .from(movements)
        .where(eq(movements.id, movementId))
        .limit(1);
      const previousDataCustomerId =
        message.data &&
        'customerResolution' in message.data &&
        message.data.customerResolution?.status === 'matched'
          ? message.data.customerResolution.customerId
          : null;
      const previousCustomerId =
        linkedMovement?.customerId ?? previousDataCustomerId;

      if (input.decision === 'reject') {
        if (!input.reason?.trim()) {
          throw dispatchEditError(
            'Provide a reason for rejecting the edit',
            400,
            'EDIT_REJECTION_REASON_REQUIRED',
          );
        }

        const decision: DispatchMessageEditDecision = {
          decision: 'rejected',
          reviewedAt: now,
          reviewedBy: reviewerId,
          previousText: message.text,
          editedText: message.pendingEdit.text,
          fromCustomerId: previousCustomerId,
          toCustomerId: null,
          reason: input.reason.trim(),
        };

        await tx
          .update(processedMessages)
          .set({
            pendingEdit: null,
            pendingEditAt: null,
            processedAt: sql`now()`,
            editDecisionHistory: getEditDecisionHistory(
              existingHistory,
              decision,
            ),
          })
          .where(eq(processedMessages.messageId, input.messageId));

        return {
          movementId,
          decision: 'rejected',
          destination: null,
        };
      }

      if (!input.customerId) {
        throw dispatchEditError(
          'Choose a destination customer',
          400,
          'DESTINATION_CUSTOMER_REQUIRED',
        );
      }

      if (
        classifyIncomingMessageType(message.pendingEdit.text) !== 'dispatch'
      ) {
        throw dispatchEditError(
          'The edited text is no longer a dispatch-details message',
          422,
          'EDITED_MESSAGE_NOT_DISPATCH',
        );
      }

      const parsed = parseDispatchDetails(message.pendingEdit.text, {
        receivedAt: message.pendingEditAt,
      });
      if (
        !parsed.data.truckNumber ||
        !parsed.data.skidNumber ||
        !parsed.data.customerName
      ) {
        throw dispatchEditError(
          'The edited message must include a recognizable truck, skid, and customer',
          422,
          'EDITED_DISPATCH_FIELDS_REQUIRED',
        );
      }

      const [movement] = await tx
        .select({
          id: movements.id,
          customerId: movements.customerId,
          truckId: movements.truckId,
          skidIdOut: movements.skidIdOut,
          truckNum: trucks.truckNum,
          truckSlugNum: trucks.slugNum,
          skidNum: skids.skidNum,
        })
        .from(movements)
        .innerJoin(trucks, eq(movements.truckId, trucks.id))
        .innerJoin(skids, eq(movements.skidIdOut, skids.id))
        .where(eq(movements.id, movementId))
        .for('update');

      if (!movement) {
        throw dispatchEditError(
          'The linked dispatch movement could not be found',
          409,
          'LINKED_MOVEMENT_NOT_FOUND',
        );
      }
      if (!movement.skidIdOut) {
        throw dispatchEditError(
          'The linked dispatch has no outgoing skid',
          409,
          'LINKED_MOVEMENT_SKID_NOT_FOUND',
        );
      }

      const truckMatch = matchDispatchAssetNumber(parsed.data.truckNumber, [
        {
          id: movement.truckId,
          number: movement.truckNum,
          aliases: movement.truckSlugNum ? [movement.truckSlugNum] : [],
        },
      ]);
      const skidMatch = matchDispatchAssetNumber(parsed.data.skidNumber, [
        { id: movement.skidIdOut, number: movement.skidNum },
      ]);
      if (truckMatch.status !== 'matched' || skidMatch.status !== 'matched') {
        throw dispatchEditError(
          'Only the destination may change; the edited truck and skid must match the existing dispatch',
          409,
          'EDITED_DISPATCH_ASSETS_CHANGED',
        );
      }

      const candidates = await findDispatchCustomerCandidates(tx);
      const selectedCustomer = candidates.find(
        (candidate) => candidate.customerId === input.customerId,
      );
      if (!selectedCustomer) {
        throw dispatchEditError(
          'Choose an active customer geofence',
          400,
          'INVALID_DESTINATION_CUSTOMER',
        );
      }
      if (!selectedCustomer.geofenceName?.trim()) {
        throw dispatchEditError(
          'Choose an active customer geofence',
          400,
          'INVALID_DESTINATION_CUSTOMER',
        );
      }

      const customerMatch = matchCustomerGeofence(
        parsed.data.customerName,
        candidates,
      );
      if (
        customerMatch.status === 'matched' &&
        customerMatch.candidate.customerId !== input.customerId
      ) {
        throw dispatchEditError(
          `The edited customer matches ${customerMatch.candidate.geofenceName}; choose that destination or reject the edit`,
          409,
          'EDITED_DESTINATION_MISMATCH',
        );
      }

      const destinationUpdate = await changeDispatchDestinationInTransaction(
        tx,
        { movementId, customerId: input.customerId },
      );
      const customerResolution: NonNullable<
        ProcessedDispatchDetails['customerResolution']
      > = {
        status: 'matched',
        matchType:
          customerMatch.status === 'matched'
            ? customerMatch.matchType
            : 'manual',
        customerId: selectedCustomer.customerId,
        customerName: selectedCustomer.customerName,
        geofenceName: selectedCustomer.geofenceName.trim(),
      };
      const decision: DispatchMessageEditDecision = {
        decision: 'accepted_destination_change',
        reviewedAt: now,
        reviewedBy: reviewerId,
        previousText: message.text,
        editedText: message.pendingEdit.text,
        fromCustomerId: movement.customerId ?? previousCustomerId,
        toCustomerId: destinationUpdate.customerId,
        reason: null,
      };
      const updatedData: ProcessedDispatchDetails = {
        ...parsed.data,
        customerResolution,
      };

      await tx
        .update(messages)
        .set({
          text: message.pendingEdit.text,
          metadata: message.pendingEdit.metadata,
        })
        .where(eq(messages.id, input.messageId));
      await tx
        .update(processedMessages)
        .set({
          data: updatedData,
          status: parsed.status,
          warnings: parsed.warnings,
          pendingEdit: null,
          pendingEditAt: null,
          processedAt: sql`now()`,
          editDecisionHistory: getEditDecisionHistory(
            existingHistory,
            decision,
          ),
        })
        .where(eq(processedMessages.messageId, input.messageId));

      return {
        movementId,
        decision: 'accepted_destination_change',
        destination: destinationUpdate.destination,
      };
    });
  } catch (error) {
    if (isActionError(error)) throw error;
    const formatted = formatDbError(error);
    throw Object.assign(new Error(formatted.message), {
      ...(formatted.code ? { code: formatted.code } : {}),
    });
  }
}
