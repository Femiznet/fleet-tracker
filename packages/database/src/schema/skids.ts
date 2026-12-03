import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { customers } from './customers';
import {
  plantStatusPriorityEnum,
  skidLocationVerificationEnum,
  skidStateEnum,
  skidStatusEnum,
} from './enums';

export const skids = pgTable(
  'skids',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    skidNum: varchar('skid_num', { length: 100 }).notNull().unique(),
    slugNum: varchar('slug_num', { length: 100 }).unique(),
    customerId: uuid('customer_id').references(() => customers.id),
    currentLoc: varchar('current_loc', { length: 255 })
      .notNull()
      .default('pending'),
    locationVerificationStatus: skidLocationVerificationEnum(
      'location_verification_status',
    ),
    status: skidStatusEnum('status').notNull().default('available'),
    state: skidStateEnum('state').notNull().default('empty'),
    isForWashing: boolean('is_for_washing').notNull().default(false),
    maintenanceNote: text('maintenance_note'),
    plantStatusPriority: plantStatusPriorityEnum('plant_status_priority'),
    isNew: boolean('is_new').default(false).notNull(),
  },
  (table) => [
    index('skids_status_location_idx').on(table.status, table.currentLoc),
    index('skids_location_verification_status_status_idx').on(
      table.locationVerificationStatus,
      table.status,
    ),
    uniqueIndex('unq_skid_num_normalized').on(
      sql`UPPER(TRIM(${table.skidNum}))`,
    ),
    check(
      'skids_is_for_washing_state_check',
      sql`NOT ${table.isForWashing} OR ${table.state} IN ('empty', 'loaded')`,
    ),
    check(
      'skids_customer_owned_not_for_washing_check',
      sql`${table.customerId} IS NULL OR NOT ${table.isForWashing}`,
    ),
    check(
      'skids_plant_status_priority_check',
      sql`${table.plantStatusPriority} IS NULL OR (${table.plantStatusPriority} = 'washing' AND ${table.isForWashing}) OR (${table.plantStatusPriority} = 'maintenance' AND ${table.status} = 'maintenance')`,
    ),
  ],
);

export type Skid = typeof skids.$inferSelect;
export type NewSkid = typeof skids.$inferInsert;
