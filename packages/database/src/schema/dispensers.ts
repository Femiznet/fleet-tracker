import { pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

export const dispensers = pgTable('dispensers', {
  id: uuid('id').primaryKey().defaultRandom(),
  dispNo: varchar('disp_no', { length: 100 }).notNull().unique(),
});

export type Dispenser = typeof dispensers.$inferSelect;
export type NewDispenser = typeof dispensers.$inferInsert;
