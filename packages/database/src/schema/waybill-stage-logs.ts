import {
  date,
  index,
  interval,
  pgTable,
  text,
  time,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { waybills } from './waybills';
import { waybillStageLogTypeEnum } from './enums';

export const waybillStageLogs = pgTable(
  'waybill_stage_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    waybillId: uuid('waybill_id')
      .notNull()
      .references(() => waybills.id, { onDelete: 'cascade' }),
    stage: waybillStageLogTypeEnum('stage').notNull(),
    departmentStage: varchar('department_stage', { length: 100 }),
    nameOnDuty: varchar('name_on_duty', { length: 255 }),
    stageDate: date('stage_date', { mode: 'string' }),
    stageTime: time('stage_time'),
    signatureUrl: text('signature_url'),
    totalTime: interval('total_time'),
  },
  (table) => [index('waybill_stage_logs_waybill_id_idx').on(table.waybillId)],
);

export type WaybillStageLog = typeof waybillStageLogs.$inferSelect;
export type NewWaybillStageLog = typeof waybillStageLogs.$inferInsert;
