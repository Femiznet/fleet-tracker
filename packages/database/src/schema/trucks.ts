import {
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { truckLocationSourceEnum, truckStatusEnum } from './enums';

export const trucks = pgTable(
  'trucks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    truckNum: varchar('truck_num', { length: 100 }).notNull().unique(),
    slugNum: varchar('slug_num', { length: 100 }).unique(),
    lat: doublePrecision('lat').notNull(),
    lon: doublePrecision('lon').notNull(),
    currentLoc: varchar('current_loc', { length: 255 })
      .notNull()
      .default('pending'),
    currentLocSource: truckLocationSourceEnum('current_loc_source')
      .notNull()
      .default('gps'),
    gpsCurrentLoc: varchar('gps_current_loc', { length: 255 }),
    gpsLocationLat: doublePrecision('gps_location_lat'),
    gpsLocationLon: doublePrecision('gps_location_lon'),
    locationUpdatedAt: timestamp('location_updated_at', { withTimezone: true }),
    speed: integer('speed').notNull(),
    status: truckStatusEnum('status').notNull().default('available'),
    maintenanceNote: text('maintenance_note'),
  },
  (table) => [index('trucks_status_idx').on(table.status)],
);

export type Truck = typeof trucks.$inferSelect;
export type NewTruck = typeof trucks.$inferInsert;
