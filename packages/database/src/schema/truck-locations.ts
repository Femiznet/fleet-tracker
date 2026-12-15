import {
  doublePrecision,
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import {
  truckLocationResolutionMethodEnum,
  truckLocationSourceEnum,
} from './enums';
import { geofenceZones } from './geofence-zone';
import { movements } from './movements';
import { trucks } from './trucks';

export const truckLocationObservations = pgTable(
  'truck_location_observations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    truckId: uuid('truck_id')
      .notNull()
      .references(() => trucks.id, { onDelete: 'cascade' }),
    movementId: uuid('movement_id').references(() => movements.id, {
      onDelete: 'set null',
    }),
    source: truckLocationSourceEnum('source').notNull(),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    lat: doublePrecision('lat').notNull(),
    lon: doublePrecision('lon').notNull(),
    resolvedLocation: varchar('resolved_location', {
      length: 255,
    }).notNull(),
    geofenceZoneId: uuid('geofence_zone_id').references(
      () => geofenceZones.id,
      { onDelete: 'set null' },
    ),
    resolutionMethod:
      truckLocationResolutionMethodEnum('resolution_method').notNull(),
  },
  (table) => [
    index('truck_location_observations_truck_observed_at_idx').on(
      table.truckId,
      table.observedAt,
    ),
    index('truck_location_observations_movement_idx').on(table.movementId),
  ],
);

export const truckCurrentLocations = pgTable(
  'truck_current_locations',
  {
    truckId: uuid('truck_id')
      .primaryKey()
      .references(() => trucks.id, { onDelete: 'cascade' }),
    observationId: uuid('observation_id')
      .notNull()
      .unique()
      .references(() => truckLocationObservations.id, {
        onDelete: 'restrict',
      }),
    effectiveLocation: varchar('effective_location', {
      length: 255,
    }).notNull(),
    effectiveLat: doublePrecision('effective_lat').notNull(),
    effectiveLon: doublePrecision('effective_lon').notNull(),
    effectiveSource: truckLocationSourceEnum('effective_source').notNull(),
    effectiveAt: timestamp('effective_at', {
      withTimezone: true,
    }).notNull(),
  },
  (table) => [
    index('truck_current_locations_effective_source_idx').on(
      table.effectiveSource,
    ),
  ],
);

export type TruckLocationObservation =
  typeof truckLocationObservations.$inferSelect;
export type NewTruckLocationObservation =
  typeof truckLocationObservations.$inferInsert;
export type TruckCurrentLocation = typeof truckCurrentLocations.$inferSelect;
export type NewTruckCurrentLocation =
  typeof truckCurrentLocations.$inferInsert;
