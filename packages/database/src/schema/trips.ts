import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tripDirectionEnum, tripStatusEnum } from './enums';
import { movements } from './movements';

export const trips = pgTable(
  'trips',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    movementId: uuid('movement_id')
      .notNull()
      .references(() => movements.id, { onDelete: 'cascade' }),
    status: tripStatusEnum('status').notNull().default('in_transit'),
    direction: tripDirectionEnum('direction').notNull(),
    origin: varchar('origin', { length: 255 }).notNull(),
    destination: varchar('destination', { length: 255 }).notNull(),
    skidOrigin: text('skid_origin'),
    arrived: boolean('arrived').notNull().default(false),
    arrivedAt: timestamp('arrived_at', { withTimezone: true }),
    gpsArrivedAt: timestamp('gps_arrived_at', { withTimezone: true }),
  },
  (table) => [
    index('trips_movement_status_direction_idx').on(
      table.movementId,
      table.status,
      table.direction,
    ),
    uniqueIndex('unq_active_movement_direction')
      .on(table.movementId, table.direction)
      .where(sql`${table.status} != 'cancelled'`),
  ],
);

export type Trip = typeof trips.$inferSelect;
export type NewTrip = typeof trips.$inferInsert;
