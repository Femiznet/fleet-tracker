import {
  date,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { skidFillings } from './skid-fillings';
import { waybillStatusEnum } from './enums';

export const waybills = pgTable(
  'waybills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: waybillStatusEnum('status').notNull().default('operations'),
    skidFillingId: uuid('skid_filling_id')
      .notNull()
      .references(() => skidFillings.id),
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
    driverName: varchar('driver_name', { length: 255 }),
    lorryNumber: varchar('lorry_number', { length: 100 }),
    driverSignatureUrl: text('driver_signature_url'),
    departureTime: timestamp('departure_time', { withTimezone: true }),
    authorizingSignatureUrl: text('authorizing_signature_url'),
    goodsReceivedBy: varchar('goods_received_by', { length: 255 }),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    receiverSignatureUrl: text('receiver_signature_url'),
    bottomRemark: text('bottom_remark'),
    motorMate: varchar('motor_mate', { length: 255 }),
  },
  (table) => [
    uniqueIndex('waybills_skid_filling_id_unique').on(table.skidFillingId),
  ],
);

export type Waybill = typeof waybills.$inferSelect;
export type NewWaybill = typeof waybills.$inferInsert;
