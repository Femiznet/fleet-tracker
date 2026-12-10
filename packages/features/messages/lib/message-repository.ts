import { and, eq, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  messages,
  processedMessages,
  type GreenApiSenderData,
  type Message,
} from '@fleet/database/schema';
import { getDispatchMessageEditDisposition } from './message-edit-policy';

export type MessageWriteResult =
  { success: true; data: Message } | { success: false; message: string };

type MessageIdentity = {
  customerId: string;
  messageId: string;
};

type MessageMetadata = MessageIdentity & {
  senderData: GreenApiSenderData;
};

type MessageContent = {
  textMessage: string;
  messageType: 'dispatch' | 'update';
};

export async function createMessage(
  message: MessageMetadata & MessageContent,
): Promise<MessageWriteResult> {
  const [savedMessage] = await db
    .insert(messages)
    .values({
      customerId: message.customerId,
      externalId: message.messageId,
      text: message.textMessage,
      type: message.messageType,
      metadata: message.senderData,
    })
    .onConflictDoNothing({ target: messages.externalId })
    .returning();

  if (savedMessage) return { success: true, data: savedMessage };

  const [existingMessage] = await db
    .select()
    .from(messages)
    .where(eq(messages.externalId, message.messageId))
    .limit(1);

  if (!existingMessage) {
    throw new Error('Duplicate message could not be retrieved');
  }
  if (existingMessage.customerId !== message.customerId) {
    return {
      success: false,
      message: `MESSAGE_ID_ALREADY_EXISTS: ${message.messageId}`,
    };
  }

  return { success: true, data: existingMessage };
}

export async function editMessage(
  message: MessageMetadata & MessageContent,
): Promise<MessageWriteResult> {
  const updatedMessage = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.customerId, message.customerId),
          eq(messages.externalId, message.messageId),
        ),
      )
      .limit(1);

    if (!existing) return null;

    const [processed] = await tx
      .select({
        reviewStatus: processedMessages.reviewStatus,
        movementId: processedMessages.movementId,
      })
      .from(processedMessages)
      .where(eq(processedMessages.messageId, existing.id))
      .for('update');
    const [originalMessage] = await tx
      .select()
      .from(messages)
      .where(eq(messages.id, existing.id))
      .for('update');

    if (!originalMessage) return null;

    const editDisposition = getDispatchMessageEditDisposition(
      processed?.reviewStatus,
      processed?.movementId,
    );

    if (editDisposition === 'hold_for_review') {
      await tx
        .update(processedMessages)
        .set({
          pendingEdit: {
            text: message.textMessage,
            metadata: message.senderData,
          },
          pendingEditAt: sql`now()`,
        })
        .where(eq(processedMessages.messageId, existing.id));
      return originalMessage;
    }

    const [updated] = await tx
      .update(messages)
      .set({
        text: message.textMessage,
        metadata: message.senderData,
        type: message.messageType,
        isProcessed: false,
      })
      .where(eq(messages.id, existing.id))
      .returning();

    if (editDisposition === 'reopen_rejected') {
      await tx
        .update(processedMessages)
        .set({
          reviewStatus: 'pending',
          reviewedAt: null,
          reviewedBy: null,
          rejectionReason: null,
        })
        .where(eq(processedMessages.messageId, existing.id));
    }

    return updated ?? null;
  });

  if (!updatedMessage) {
    return {
      success: false,
      message: `MESSAGE_NOT_FOUND_FOR_EDIT: ${message.messageId}`,
    };
  }

  return { success: true, data: updatedMessage };
}

export async function deleteMessage(
  message: MessageIdentity,
): Promise<MessageWriteResult> {
  const [deletedMessage] = await db
    .delete(messages)
    .where(
      and(
        eq(messages.customerId, message.customerId),
        eq(messages.externalId, message.messageId),
      ),
    )
    .returning();

  if (!deletedMessage) {
    return {
      success: false,
      message: `MESSAGE_NOT_FOUND_FOR_DELETE: ${message.messageId}`,
    };
  }

  return { success: true, data: deletedMessage };
}
