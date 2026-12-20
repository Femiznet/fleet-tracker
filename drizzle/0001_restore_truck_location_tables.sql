DO $$
BEGIN
  CREATE TYPE "public"."truck_location_resolution_method" AS ENUM (
    'geofence',
    'address',
    'manual',
    'previous',
    'unknown'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  CREATE TYPE "public"."truck_operational_state" AS ENUM (
    'available',
    'standby',
    'maintenance'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "public"."truck_location_observations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "truck_id" uuid NOT NULL,
  "movement_id" uuid,
  "source" "public"."truck_location_source" NOT NULL,
  "observed_at" timestamp with time zone NOT NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL,
  "lat" double precision NOT NULL,
  "lon" double precision NOT NULL,
  "resolved_location" varchar(255) NOT NULL,
  "geofence_zone_id" uuid,
  "resolution_method" "public"."truck_location_resolution_method" NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "public"."truck_current_locations" (
  "truck_id" uuid PRIMARY KEY NOT NULL,
  "observation_id" uuid NOT NULL,
  "effective_location" varchar(255) NOT NULL,
  "effective_lat" double precision NOT NULL,
  "effective_lon" double precision NOT NULL,
  "effective_source" "public"."truck_location_source" NOT NULL,
  "effective_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'truck_location_observations_truck_id_trucks_id_fk'
      AND conrelid = 'public.truck_location_observations'::regclass
  ) THEN
    ALTER TABLE "public"."truck_location_observations"
      ADD CONSTRAINT "truck_location_observations_truck_id_trucks_id_fk"
      FOREIGN KEY ("truck_id") REFERENCES "public"."trucks"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'truck_location_observations_movement_id_movements_id_fk'
      AND conrelid = 'public.truck_location_observations'::regclass
  ) THEN
    ALTER TABLE "public"."truck_location_observations"
      ADD CONSTRAINT "truck_location_observations_movement_id_movements_id_fk"
      FOREIGN KEY ("movement_id") REFERENCES "public"."movements"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'truck_location_observations_geofence_zone_id_geofence_zones_id_fk'
      AND conrelid = 'public.truck_location_observations'::regclass
  ) THEN
    ALTER TABLE "public"."truck_location_observations"
      ADD CONSTRAINT "truck_location_observations_geofence_zone_id_geofence_zones_id_fk"
      FOREIGN KEY ("geofence_zone_id") REFERENCES "public"."geofence_zones"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'truck_current_locations_observation_id_unique'
      AND conrelid = 'public.truck_current_locations'::regclass
  ) THEN
    ALTER TABLE "public"."truck_current_locations"
      ADD CONSTRAINT "truck_current_locations_observation_id_unique"
      UNIQUE ("observation_id");
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'truck_current_locations_truck_id_trucks_id_fk'
      AND conrelid = 'public.truck_current_locations'::regclass
  ) THEN
    ALTER TABLE "public"."truck_current_locations"
      ADD CONSTRAINT "truck_current_locations_truck_id_trucks_id_fk"
      FOREIGN KEY ("truck_id") REFERENCES "public"."trucks"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'truck_current_locations_observation_id_truck_location_observations_id_fk'
      AND conrelid = 'public.truck_current_locations'::regclass
  ) THEN
    ALTER TABLE "public"."truck_current_locations"
      ADD CONSTRAINT "truck_current_locations_observation_id_truck_location_observations_id_fk"
      FOREIGN KEY ("observation_id")
      REFERENCES "public"."truck_location_observations"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION;
  END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "truck_current_locations_effective_source_idx"
  ON "public"."truck_current_locations" USING btree ("effective_source");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "truck_location_observations_truck_observed_at_idx"
  ON "public"."truck_location_observations" USING btree ("truck_id", "observed_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "truck_location_observations_movement_idx"
  ON "public"."truck_location_observations" USING btree ("movement_id");
--> statement-breakpoint
ALTER TABLE "public"."trucks"
  ADD COLUMN IF NOT EXISTS "operational_state" "public"."truck_operational_state"
  DEFAULT 'available' NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trucks_operational_state_idx"
  ON "public"."trucks" USING btree ("operational_state");