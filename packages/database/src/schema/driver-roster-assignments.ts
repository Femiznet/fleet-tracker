import { sql } from 'drizzle-orm';
import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { drivers } from './drivers';
import { motormates } from './motormates';
import { trucks } from './trucks';

export const driverRosterAssignments = pgTable(
  'driver_roster_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    truckId: uuid('truck_id').references(() => trucks.id),
    motormateId: uuid('motormate_id').references(() => motormates.id),
    assignedAt: timestamp('assigned_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    index('driver_roster_assignments_driver_id_idx').on(table.driverId),
    uniqueIndex('driver_roster_assignments_active_driver_unique')
      .on(table.driverId)
      .where(sql`${table.endedAt} IS NULL`),
    uniqueIndex('driver_roster_assignments_active_truck_unique')
      .on(table.truckId)
      .where(sql`${table.endedAt} IS NULL AND ${table.truckId} IS NOT NULL`),
    uniqueIndex('driver_roster_assignments_active_motormate_unique')
      .on(table.motormateId)
      .where(
        sql`${table.endedAt} IS NULL AND ${table.motormateId} IS NOT NULL`,
      ),
  ],
);

export type DriverRosterAssignment =
  typeof driverRosterAssignments.$inferSelect;
export type NewDriverRosterAssignment =
  typeof driverRosterAssignments.$inferInsert;
