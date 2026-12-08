import { numeric, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

export const dispensers = pgTable('dispensers', {
  id: uuid('id').primaryKey().defaultRandom(),
  dispNo: varchar('disp_no', { length: 100 }).notNull().unique(),
  currentKg: numeric('current_kg', { precision: 12, scale: 3 })
    .notNull()
    .default('0'),
});

export type Dispenser = typeof dispensers.$inferSelect;
export type NewDispenser = typeof dispensers.$inferInsert;
