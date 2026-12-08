import { sql } from 'drizzle-orm';
import {
  index,
  interval,
  numeric,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { dispensers } from './dispensers';
import { skids } from './skids';

export const skidFillings = pgTable(
  'skid_fillings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    skidId: uuid('skid_id')
      .notNull()
      .references(() => skids.id),
    dispenserId: uuid('dispenser_id')
      .notNull()
      .references(() => dispensers.id),
    residualPressure: numeric('residual_pressure', {
      precision: 8,
      scale: 2,
    }).notNull(),
    dischargePressure: numeric('discharge_pressure', { precision: 8, scale: 2 })
      .notNull()
      .default('250'),
    startTime: timestamp('start_time', { withTimezone: true })
      .notNull()
      .defaultNow(),
    stopTime: timestamp('stop_time', { withTimezone: true }),
    totalTime: interval('total_time').generatedAlwaysAs(
      sql`"stop_time" - "start_time"`,
    ),
    initialKg: numeric('initial_kg', { precision: 12, scale: 3 }).notNull(),
    finalKg: numeric('final_kg', { precision: 12, scale: 3 }),
    netKg: numeric('net_kg', { precision: 12, scale: 3 }).generatedAlwaysAs(
      sql`"final_kg" - "initial_kg"`,
    ),
    scmFilled: numeric('scm_filled', {
      precision: 12,
      scale: 3,
    }).generatedAlwaysAs(sql`("final_kg" - "initial_kg") * 1.4`),
  },
  (table) => [
    index('skid_fillings_skid_id_idx').on(table.skidId),
    index('skid_fillings_dispenser_id_idx').on(table.dispenserId),
  ],
);

export type SkidFilling = typeof skidFillings.$inferSelect;
export type NewSkidFilling = typeof skidFillings.$inferInsert;
