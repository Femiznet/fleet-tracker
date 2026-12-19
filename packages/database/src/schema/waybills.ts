import { sql } from 'drizzle-orm';
import {
  date,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { skidFillings } from './skid-fillings';
import { dispensers } from './dispensers';
import { skids } from './skids';
import { waybillStatusEnum } from './enums';

export type OperationsWaybillSnapshot = {
  createdAt: string;
  waybillNumber: string | null;
  orderDate: string | null;
  loadingStation: string | null;
  shipTo: string | null;
  location: string | null;
  temperatureC: string | null;
  remark: string | null;
  preparedByName: string | null;
  timeCredited: string | null;
  skidNumber: string;
  dispenserNumber: string;
  residualPressure: string;
  dischargePressure: string;
  startTime: string | null;
  stopTime: string | null;
  initialKg: string;
  finalKg: string | null;
  netKg: string | null;
  scmFilled: string | null;
};

export const waybills = pgTable(
  'waybills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: waybillStatusEnum('status').notNull().default('operations'),
    skidFillingId: uuid('skid_filling_id')
      .notNull()
      .references(() => skidFillings.id),
    skidId: uuid('skid_id').references(() => skids.id),
    dispenserId: uuid('dispenser_id').references(() => dispensers.id),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    operationsSnapshot: jsonb(
      'operations_snapshot',
    ).$type<OperationsWaybillSnapshot>(),
    waybillNumber: varchar('waybill_number', { length: 100 }).unique(),
    orderDate: date('order_date', { mode: 'string' }),
    loadingStation: varchar('loading_station', { length: 255 }),
    temperatureC: numeric('temperature_c', {
      precision: 8,
      scale: 2,
    }).default('35'),
    remark: text('remark'),
    preparedByName: varchar('prepared_by_name', { length: 255 }),
    preparedBySignatureUrl: text('prepared_by_signature_url'),
    timeCredited: timestamp('time_credited', { withTimezone: true }),
    shipTo: varchar('ship_to', { length: 255 }),
    location: varchar('location', { length: 255 }),
    driverSignatureUrl: text('driver_signature_url'),
    departureTime: timestamp('departure_time', { withTimezone: true }),
    authorizingSignatureUrl: text('authorizing_signature_url'),
    goodsReceivedBy: varchar('goods_received_by', { length: 255 }),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    receiverSignatureUrl: text('receiver_signature_url'),
    bottomRemark: text('bottom_remark'),
  },
  (table) => [
    uniqueIndex('waybills_skid_filling_id_unique').on(table.skidFillingId),
    uniqueIndex('waybills_pending_assets_unique')
      .on(table.skidId, table.dispenserId)
      .where(sql`${table.status} = 'operations'`),
  ],
);

export type Waybill = typeof waybills.$inferSelect;
export type NewWaybill = typeof waybills.$inferInsert;
