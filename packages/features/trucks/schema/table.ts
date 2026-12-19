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
import {
  truckLocationSourceEnum,
  truckStatusEnum,
  truckZoneEnum,
} from './enums';

export const trucks = pgTable(
  'trucks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    truckNum: varchar('truck_num', { length: 100 }).notNull().unique(),
    slugNum: varchar('slug_num', { length: 100 }).unique(),

    // Coordinates
    lat: doublePrecision('lat').notNull(),
    lon: doublePrecision('lon').notNull(),

    // Location State (Strict Geofence Zone + Human Readable Name)
    zone: truckZoneEnum('zone').notNull().default('unknown'),
    currentLoc: varchar('current_loc', { length: 255 })
      .notNull()
      .default('pending'),
    currentLocSource: truckLocationSourceEnum('current_loc_source')
      .notNull()
      .default('gps'),

    // Raw GPS for 'LIVE' tracking
    gpsCurrentLoc: varchar('gps_current_loc', { length: 255 }),
    gpsLocationLat: doublePrecision('gps_location_lat'),
    gpsLocationLon: doublePrecision('gps_location_lon'),
    locationUpdatedAt: timestamp('location_updated_at', { withTimezone: true }),
    speed: integer('speed').notNull(),

    // Operational State
    status: truckStatusEnum('status').notNull().default('available'),
    previousStatus: truckStatusEnum('previous_status'),
    maintenanceNote: text('maintenance_note'),

    // Concurrency Lock
    version: integer('version').notNull().default(1),
  },
  (table) => [
    index('trucks_status_idx').on(table.status),
    index('trucks_zone_idx').on(table.zone),
  ],
);

export type Truck = typeof trucks.$inferSelect;
export type NewTruck = typeof trucks.$inferInsert;
