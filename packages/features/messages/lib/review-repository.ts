import { desc, eq } from 'drizzle-orm';
import { db } from '@fleet/database';
import { customers, messages, processedMessages } from '@fleet/database/schema';

export async function listDispatchMessagesForReview() {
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
    })
    .from(processedMessages)
    .innerJoin(messages, eq(processedMessages.messageId, messages.id))
    .innerJoin(customers, eq(messages.customerId, customers.id))
    .where(eq(messages.type, 'dispatch'))
    .orderBy(desc(messages.createdAt), desc(processedMessages.processedAt));

  return rows.map((row) => ({
    messageId: row.messageId,
    sourceCustomerName: row.sourceCustomerName,
    senderName: row.senderData.senderName,
    text: row.text,
    receivedAt: row.receivedAt?.toISOString() ?? null,
    status: row.status,
    warnings: row.warnings,
    data: row.data,
  }));
}
