import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { customers } from './customers';
import { movements } from './movements';
import type {
  CustomerUpdateMessage,
  DispatchMessageEditDecision,
  GreenApiSenderData,
  PendingDispatchMessageEdit,
  ProcessedDispatchDetails,
} from './message-types';
import { messageTypeEnum } from './enums';

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    externalId: text('external_id').notNull().unique(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    text: text('text').notNull(),
    metadata: jsonb('metadata').$type<GreenApiSenderData>().notNull(),
    type: messageTypeEnum('type').notNull(),
    isProcessed: boolean('is_processed').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('messages_is_processed_created_at_idx').on(
      table.isProcessed,
      table.createdAt,
    ),
  ],
);

export const processedMessages = pgTable(
  'processed_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messageId: uuid('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    status: text('status', {
      enum: ['ok', 'needs_review', 'failed'],
    }).notNull(),
    warnings: jsonb('warnings').$type<string[]>().notNull().default([]),
    data: jsonb('data').$type<
      CustomerUpdateMessage | ProcessedDispatchDetails
    >(),
    reviewStatus: text('review_status', {
      enum: ['pending', 'approved', 'rejected'],
    })
      .notNull()
      .default('pending'),
    movementId: uuid('movement_id').references(() => movements.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewedBy: text('reviewed_by'),
    rejectionReason: text('rejection_reason'),
    processedAt: timestamp('processed_at', { withTimezone: true }).defaultNow(),
    pendingEdit: jsonb('pending_edit').$type<PendingDispatchMessageEdit>(),
    pendingEditAt: timestamp('pending_edit_at', { withTimezone: true }),
    editDecisionHistory: jsonb('edit_decision_history')
      .$type<DispatchMessageEditDecision[]>()
      .notNull()
      .default([]),
  },
  (table) => [
    uniqueIndex('processed_messages_movement_id_unique').on(table.movementId),
  ],
);

export type ProcessedMessage = typeof processedMessages.$inferSelect;
export type NewProcessedMessage = typeof processedMessages.$inferInsert;
export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
