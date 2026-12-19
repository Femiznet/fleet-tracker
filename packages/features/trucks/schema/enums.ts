import { pgEnum } from 'drizzle-orm/pg-core';

// WHERE the truck is physically (Updated by GPS / Geofence)
export const truckZoneEnum = pgEnum('truck_zone', [
  'in_plant',
  'in_transit',
  'at_destination',
  'at_customer',
  'unknown',
]);

// WHAT the truck is doing (Updated by Rules / Dispatch)
export const truckStatusEnum = pgEnum('truck_status', [
  'available',
  'standby',
  'dispatched',
  'maintenance',
]);

export const truckLocationSourceEnum = pgEnum('truck_location_source', [
  'gps',
  'manual',
]);
