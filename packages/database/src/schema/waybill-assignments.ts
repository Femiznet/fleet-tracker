import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { drivers } from './drivers';
import { motormates } from './motormates';
import { trucks } from './trucks';
import { waybillAssignmentEndReasonEnum } from './enums';
import { waybills } from './waybills';

export const waybillAssignments = pgTable(
  'waybill_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    waybillId: uuid('waybill_id')
      .notNull()
      .references(() => waybills.id, { onDelete: 'cascade' }),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    truckId: uuid('truck_id')
      .notNull()
      .references(() => trucks.id),
    motormateId: uuid('motormate_id')
      .notNull()
      .references(() => motormates.id),
    assignedAt: timestamp('assigned_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    endReason: waybillAssignmentEndReasonEnum('end_reason'),
  },
  (table) => [
    index('waybill_assignments_waybill_id_idx').on(table.waybillId),
    uniqueIndex('waybill_assignments_active_waybill_unique')
      .on(table.waybillId)
      .where(sql`${table.endedAt} IS NULL`),
    uniqueIndex('waybill_assignments_active_driver_unique')
      .on(table.driverId)
      .where(sql`${table.endedAt} IS NULL`),
    uniqueIndex('waybill_assignments_active_truck_unique')
      .on(table.truckId)
      .where(sql`${table.endedAt} IS NULL`),
    uniqueIndex('waybill_assignments_active_motormate_unique')
      .on(table.motormateId)
      .where(sql`${table.endedAt} IS NULL`),
    check(
      'waybill_assignments_end_state_check',
      sql`(${table.endedAt} IS NULL AND ${table.endReason} IS NULL) OR (${table.endedAt} IS NOT NULL AND ${table.endReason} IS NOT NULL)`,
    ),
  ],
);

export type WaybillAssignment = typeof waybillAssignments.$inferSelect;
export type NewWaybillAssignment = typeof waybillAssignments.$inferInsert;
