import {
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { messages } from './messages';
import { movements } from './movements';

export const dispatchCreatedNotifications = pgTable(
  'dispatch_created_notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    movementId: uuid('movement_id')
      .notNull()
      .references(() => movements.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('dispatch_created_notifications_message_id_unique').on(
      table.messageId,
    ),
    uniqueIndex('dispatch_created_notifications_movement_id_unique').on(
      table.movementId,
    ),
    index('dispatch_created_notifications_created_at_idx').on(table.createdAt),
  ],
);

export const dispatchCreatedNotificationDismissals = pgTable(
  'dispatch_created_notification_dismissals',
  {
    userId: text('user_id').notNull(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => dispatchCreatedNotifications.id, {
        onDelete: 'cascade',
      }),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.notificationId],
    }),
  ],
);

export const dispatchCreatedNotificationReads = pgTable(
  'dispatch_created_notification_reads',
  {
    userId: text('user_id').notNull(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => dispatchCreatedNotifications.id, {
        onDelete: 'cascade',
      }),
    readAt: timestamp('read_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.notificationId],
    }),
  ],
);
