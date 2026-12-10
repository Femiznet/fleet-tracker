import {
  primaryKey,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { index } from 'drizzle-orm/pg-core';
import { tripDirectionEnum, trackingModeEnum } from './enums';
import { movements } from './movements';
import { trips } from './trips';

export const arrivalNotifications = pgTable(
  'arrival_notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    movementId: uuid('movement_id')
      .notNull()
      .references(() => movements.id, { onDelete: 'cascade' }),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    direction: tripDirectionEnum('direction').notNull(),
    truckNum: varchar('truck_num', { length: 255 }).notNull(),
    destination: varchar('destination', { length: 255 }).notNull(),
    trackingMode: trackingModeEnum('tracking_mode').notNull(),
    arrivedAt: timestamp('arrived_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('arrival_notifications_created_at_idx').on(table.createdAt),
  ],
);

export const arrivalNotificationDismissals = pgTable(
  'arrival_notification_dismissals',
  {
    userId: text('user_id').notNull(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => arrivalNotifications.id, { onDelete: 'cascade' }),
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

export const arrivalNotificationReads = pgTable(
  'arrival_notification_reads',
  {
    userId: text('user_id').notNull(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => arrivalNotifications.id, { onDelete: 'cascade' }),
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
