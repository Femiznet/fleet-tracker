CREATE TYPE "public"."customer_skid_loading_state" AS ENUM('empty', 'loading', 'loaded', 'on_hold');--> statement-breakpoint
CREATE TYPE "public"."customer_type" AS ENUM('waybill', 'meter', 'self-pick');--> statement-breakpoint
CREATE TYPE "public"."geofence_zone_type" AS ENUM('plant', 'customer', 'service', 'other');--> statement-breakpoint
CREATE TYPE "public"."message_type" AS ENUM('update', 'dispatch');--> statement-breakpoint
CREATE TYPE "public"."movement_status" AS ENUM('in_progress', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."movement_type" AS ENUM('dispatch', 'service', 'others', 'pickup');--> statement-breakpoint
CREATE TYPE "public"."plant_status_priority" AS ENUM('washing', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."processing_status" AS ENUM('needs review', 'pending', 'failed', 'processed');--> statement-breakpoint
CREATE TYPE "public"."skid_state" AS ENUM('empty', 'loading', 'loaded', 'on_hold');--> statement-breakpoint
CREATE TYPE "public"."skid_status" AS ENUM('available', 'in_transit', 'at_customer', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."tracking_mode" AS ENUM('live', 'manual');--> statement-breakpoint
CREATE TYPE "public"."direction" AS ENUM('outbound', 'inbound');--> statement-breakpoint
CREATE TYPE "public"."trip_status" AS ENUM('in_transit', 'arrived', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."truck_location_source" AS ENUM('gps', 'manual');--> statement-breakpoint
CREATE TYPE "public"."truck_status" AS ENUM('available', 'in_transit', 'standby', 'at_customer', 'maintenance');--> statement-breakpoint
CREATE TABLE "ai_configurations" (
	"endpoint_url" varchar(500) NOT NULL,
	"provider" varchar(100) NOT NULL,
	"model" varchar(200) NOT NULL,
	"encrypted_api_key" text NOT NULL,
	"active" boolean DEFAULT true,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "customer_skid_loadings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid,
	"customer_name" varchar(255),
	"skid_num" varchar(100) NOT NULL,
	"state" "customer_skid_loading_state" DEFAULT 'empty' NOT NULL,
	"arrived_at" timestamp with time zone DEFAULT now() NOT NULL,
	"loaded_at" timestamp with time zone,
	"dispatched_at" timestamp with time zone,
	CONSTRAINT "customer_skid_loading_number_not_empty" CHECK (btrim("customer_skid_loadings"."skid_num") <> ''),
	CONSTRAINT "customer_skid_loading_customer_name_not_empty" CHECK ("customer_skid_loadings"."customer_name" IS NULL OR btrim("customer_skid_loadings"."customer_name") <> ''),
	CONSTRAINT "customer_skid_loading_dispatch_requires_loaded" CHECK ("customer_skid_loadings"."dispatched_at" IS NULL OR "customer_skid_loadings"."state" = 'loaded')
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"geofence_name" varchar(100),
	"location" varchar(255),
	"customer_type" "customer_type" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_name_unique" UNIQUE("name"),
	CONSTRAINT "customers_geofence_name_unique" UNIQUE("geofence_name")
);
--> statement-breakpoint
CREATE TABLE "drivers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"phone" varchar(255),
	"current_truck" varchar(20),
	CONSTRAINT "drivers_name_unique" UNIQUE("name"),
	CONSTRAINT "drivers_phone_unique" UNIQUE("phone"),
	CONSTRAINT "drivers_current_truck_unique" UNIQUE("current_truck")
);
--> statement-breakpoint
CREATE TABLE "geofence_zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"geofence_name" text,
	"type" "geofence_zone_type" DEFAULT 'other' NOT NULL,
	"center_lat" double precision,
	"center_lon" double precision,
	"radius_meters" double precision,
	"sample_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "geofence_zones_geofence_name_unique" UNIQUE("geofence_name")
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"text" text NOT NULL,
	"metadata" jsonb NOT NULL,
	"type" "message_type" NOT NULL,
	"is_processed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "messages_external_id_unique" UNIQUE("external_id")
);
--> statement-breakpoint
CREATE TABLE "motormates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"phone" varchar(255),
	"current_driver" varchar(255),
	CONSTRAINT "motormates_name_unique" UNIQUE("name"),
	CONSTRAINT "motormates_phone_unique" UNIQUE("phone"),
	CONSTRAINT "motormates_current_driver_unique" UNIQUE("current_driver")
);
--> statement-breakpoint
CREATE TABLE "movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"type" "movement_type" NOT NULL,
	"status" "movement_status" DEFAULT 'in_progress' NOT NULL,
	"tracking_mode" "tracking_mode" DEFAULT 'live' NOT NULL,
	"truck_id" uuid NOT NULL,
	"customer_id" uuid,
	"skid_id_out" uuid,
	"skid_id_in" uuid,
	"skid_in_state" "skid_state",
	"note" text,
	"completion_note" text,
	"cancellation_reason" text,
	CONSTRAINT "chk_dispatch_requires_skid_out" CHECK ("movements"."type" != 'dispatch' OR "movements"."skid_id_out" IS NOT NULL),
	CONSTRAINT "chk_dispatch_requires_customer" CHECK ("movements"."type" != 'dispatch' OR "movements"."customer_id" IS NOT NULL),
	CONSTRAINT "chk_completed_dispatch_requires_skid_in_or_note" CHECK ("movements"."type" != 'dispatch' OR "movements"."status" != 'completed' OR "movements"."skid_id_in" IS NOT NULL OR ("movements"."note" IS NOT NULL AND TRIM("movements"."note") != '') OR ("movements"."completion_note" IS NOT NULL AND TRIM("movements"."completion_note") != '')),
	CONSTRAINT "chk_others_or_service_requires_note" CHECK ("movements"."type" NOT IN ('others', 'service') OR ("movements"."note" IS NOT NULL AND TRIM("movements"."note") != ''))
);
--> statement-breakpoint
CREATE TABLE "plant_status" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"officers_on_duty" varchar(255) DEFAULT '' NOT NULL,
	"metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plant_status_singleton_id_check" CHECK ("plant_status"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "processed_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"status" text NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"data" jsonb,
	"processed_at" timestamp DEFAULT now(),
	CONSTRAINT "processed_messages_message_id_unique" UNIQUE("message_id")
);
--> statement-breakpoint
CREATE TABLE "skids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"skid_num" varchar(100) NOT NULL,
	"slug_num" varchar(100),
	"customer_id" uuid,
	"current_loc" varchar(255) DEFAULT 'pending' NOT NULL,
	"status" "skid_status" DEFAULT 'available' NOT NULL,
	"state" "skid_state" DEFAULT 'empty' NOT NULL,
	"is_for_washing" boolean DEFAULT false NOT NULL,
	"maintenance_note" text,
	"plant_status_priority" "plant_status_priority",
	"is_new" boolean DEFAULT false NOT NULL,
	CONSTRAINT "skids_skid_num_unique" UNIQUE("skid_num"),
	CONSTRAINT "skids_slug_num_unique" UNIQUE("slug_num"),
	CONSTRAINT "skids_is_for_washing_state_check" CHECK (NOT "skids"."is_for_washing" OR "skids"."state" IN ('empty', 'loaded')),
	CONSTRAINT "skids_customer_owned_not_for_washing_check" CHECK ("skids"."customer_id" IS NULL OR NOT "skids"."is_for_washing"),
	CONSTRAINT "skids_plant_status_priority_check" CHECK ("skids"."plant_status_priority" IS NULL OR ("skids"."plant_status_priority" = 'washing' AND "skids"."is_for_washing") OR ("skids"."plant_status_priority" = 'maintenance' AND "skids"."status" = 'maintenance'))
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"movement_id" uuid NOT NULL,
	"status" "trip_status" DEFAULT 'in_transit' NOT NULL,
	"direction" "direction" NOT NULL,
	"origin" varchar(255) NOT NULL,
	"destination" varchar(255) NOT NULL,
	"skid_origin" text,
	"arrived" boolean DEFAULT false NOT NULL,
	"arrived_at" timestamp with time zone,
	"gps_arrived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "trucks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"truck_num" varchar(100) NOT NULL,
	"slug_num" varchar(100),
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"current_loc" varchar(255) DEFAULT 'pending' NOT NULL,
	"current_loc_source" "truck_location_source" DEFAULT 'gps' NOT NULL,
	"gps_current_loc" varchar(255),
	"gps_location_lat" double precision,
	"gps_location_lon" double precision,
	"location_updated_at" timestamp with time zone,
	"speed" integer NOT NULL,
	"status" "truck_status" DEFAULT 'available' NOT NULL,
	"maintenance_note" text,
	CONSTRAINT "trucks_truck_num_unique" UNIQUE("truck_num"),
	CONSTRAINT "trucks_slug_num_unique" UNIQUE("slug_num")
);
--> statement-breakpoint
ALTER TABLE "customer_skid_loadings" ADD CONSTRAINT "customer_skid_loadings_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_current_truck_trucks_truck_num_fk" FOREIGN KEY ("current_truck") REFERENCES "public"."trucks"("truck_num") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "motormates" ADD CONSTRAINT "motormates_current_driver_drivers_name_fk" FOREIGN KEY ("current_driver") REFERENCES "public"."drivers"("name") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_truck_id_trucks_id_fk" FOREIGN KEY ("truck_id") REFERENCES "public"."trucks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_skid_id_out_skids_id_fk" FOREIGN KEY ("skid_id_out") REFERENCES "public"."skids"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movements" ADD CONSTRAINT "movements_skid_id_in_skids_id_fk" FOREIGN KEY ("skid_id_in") REFERENCES "public"."skids"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processed_messages" ADD CONSTRAINT "processed_messages_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processed_messages" ADD CONSTRAINT "processed_messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skids" ADD CONSTRAINT "skids_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_movement_id_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."movements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "unq_active_customer_skid_loading" ON "customer_skid_loadings" USING btree (lower(btrim("skid_num"))) WHERE "customer_skid_loadings"."dispatched_at" IS NULL;--> statement-breakpoint
CREATE INDEX "customer_skid_loadings_dispatched_at_idx" ON "customer_skid_loadings" USING btree ("dispatched_at");--> statement-breakpoint
CREATE INDEX "customer_skid_loadings_customer_id_idx" ON "customer_skid_loadings" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "unq_active_movement_per_truck" ON "movements" USING btree ("truck_id") WHERE "movements"."status" = 'in_progress';--> statement-breakpoint
CREATE UNIQUE INDEX "unq_active_movement_direction" ON "trips" USING btree ("movement_id","direction") WHERE "trips"."status" != 'cancelled';
--> statement-breakpoint
DROP FUNCTION IF EXISTS cancel_dispatch(UUID, TEXT);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cancel_movement(
  p_movement_id UUID,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_truck_loc VARCHAR;
  v_reason TEXT;
BEGIN
  v_reason := NULLIF(TRIM(p_reason), '');

  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required';
  END IF;

  IF LENGTH(v_reason) > 500 THEN
    RAISE EXCEPTION 'Cancellation reason must be 500 characters or fewer';
  END IF;

  SELECT *
  INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Only an in-progress movement can be cancelled';
  END IF;

  SELECT current_loc
  INTO v_truck_loc
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  PERFORM 1
  FROM skids
  WHERE id IN (v_movement.skid_id_out, v_movement.skid_id_in)
  ORDER BY id
  FOR UPDATE;

  UPDATE movements
  SET status = 'cancelled',
      closed_at = NOW(),
      cancellation_reason = v_reason
  WHERE id = p_movement_id;

  UPDATE trips
  SET status = 'cancelled'
  WHERE movement_id = p_movement_id
    AND status = 'in_transit';

  UPDATE trucks
  SET status = CASE
    WHEN trucks.status = 'maintenance' THEN 'maintenance'::truck_status
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'plant'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) THEN 'available'::truck_status
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'customer'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) THEN 'at_customer'::truck_status
    ELSE 'standby'::truck_status
  END
  WHERE id = v_movement.truck_id;

  UPDATE skids
  SET status = CASE
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'customer'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(skids.current_loc))
    ) THEN 'at_customer'::skid_status
    WHEN current_loc IS NOT NULL
      AND TRIM(current_loc) != ''
      AND UPPER(TRIM(current_loc)) != 'PENDING'
    THEN 'available'::skid_status
    ELSE status
  END
  WHERE id IN (v_movement.skid_id_out, v_movement.skid_id_in)
    AND status = 'in_transit';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cancel_trip(
  p_trip_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement_id UUID;
  v_movement movements%ROWTYPE;
  v_trip trips%ROWTYPE;
  v_skid_id UUID;
BEGIN
  SELECT movement_id
  INTO v_movement_id
  FROM trips
  WHERE id = p_trip_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  SELECT *
  INTO v_movement
  FROM movements
  WHERE id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Only trips on an in-progress movement can be cancelled';
  END IF;

  PERFORM 1
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  SELECT *
  INTO v_trip
  FROM trips
  WHERE id = p_trip_id
    AND movement_id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  IF v_trip.status != 'in_transit' THEN
    RAISE EXCEPTION 'Only in-transit trips can be cancelled (Current status: %)', v_trip.status;
  END IF;

  v_skid_id := COALESCE(v_movement.skid_id_out, v_movement.skid_id_in);

  IF v_skid_id IS NOT NULL THEN
    PERFORM 1
    FROM skids
    WHERE id = v_skid_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Movement skid not found';
    END IF;

    IF v_trip.skid_origin IS NULL THEN
      RAISE EXCEPTION 'The original skid location is unavailable; this trip cannot be safely cancelled';
    END IF;
  END IF;

  IF v_trip.direction = 'outbound' THEN
    UPDATE movements
    SET status = 'cancelled',
        closed_at = NOW()
    WHERE id = v_movement_id;

    UPDATE trips
    SET status = 'cancelled'
    WHERE movement_id = v_movement_id
      AND status = 'in_transit';

    PERFORM set_config('app.trip_cancellation_location_update', 'true', TRUE);

    UPDATE trucks
    SET current_loc = v_trip.origin,
        current_loc_source = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN 'manual'::truck_location_source
          ELSE 'gps'::truck_location_source
        END,
        gps_location_lat = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lat
          ELSE gps_location_lat
        END,
        gps_location_lon = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lon
          ELSE gps_location_lon
        END,
        status = 'available'
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'false', TRUE);

    IF v_skid_id IS NOT NULL THEN
      UPDATE skids
      SET current_loc = v_trip.skid_origin,
          status = 'available'
      WHERE id = v_skid_id;
    END IF;
  ELSE
    UPDATE trips
    SET status = 'cancelled'
    WHERE id = p_trip_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'true', TRUE);

    UPDATE trucks
    SET current_loc = v_trip.origin,
        current_loc_source = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN 'manual'::truck_location_source
          ELSE 'gps'::truck_location_source
        END,
        gps_location_lat = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lat
          ELSE gps_location_lat
        END,
        gps_location_lon = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lon
          ELSE gps_location_lon
        END,
        status = 'at_customer'
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'false', TRUE);

    IF v_skid_id IS NOT NULL THEN
      UPDATE skids
      SET current_loc = v_trip.skid_origin,
          status = 'at_customer'
      WHERE id = v_skid_id;
    END IF;
  END IF;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS complete_dispatch(UUID, UUID, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION complete_dispatch(
  p_movement_id UUID,
  p_skid_id_in UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  skid_in_state skid_state DEFAULT 'empty'
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_truck_loc VARCHAR;
  v_truck_gps_loc VARCHAR;
  v_customer_geofence VARCHAR;
  v_skid_in_id UUID;
  v_skid_in_status skid_status;
  v_skid_in_loc VARCHAR;
  v_inbound_origin VARCHAR;
  v_final_note TEXT;
  v_inbound_status trip_status;
BEGIN
  -- 1. Lock and fetch the movement
  SELECT * INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.type NOT IN ('dispatch', 'pickup') THEN
    RAISE EXCEPTION 'This function only completes dispatch or pickup movements';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Movement is already %', v_movement.status;
  END IF;

  -- Use newly passed skid_id_in, or fallback to one already set on create_pickup
  v_skid_in_id := COALESCE(p_skid_id_in, v_movement.skid_id_in);
  v_final_note := COALESCE(
    NULLIF(TRIM(p_note), ''),
    NULLIF(TRIM(v_movement.completion_note), '')
  );

  IF v_skid_in_id IS NULL THEN
    IF v_movement.type = 'pickup' AND v_final_note IS NULL THEN
      RAISE EXCEPTION 'A return note is required when no skid is recorded';
    END IF;

    IF v_movement.type = 'dispatch'
      AND v_final_note IS NULL
      AND NULLIF(TRIM(v_movement.note), '') IS NULL
    THEN
      RAISE EXCEPTION 'A returned skid (skid_id_in) or a completion note is required';
    END IF;
  END IF;

  -- 3. Validate the return arrival. Manual tracking records it at completion;
  -- live tracking must already have recorded it from truck telemetry.
  SELECT current_loc, gps_current_loc
  INTO v_truck_loc, v_truck_gps_loc
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF v_movement.type = 'dispatch' THEN
    IF v_movement.tracking_mode = 'manual' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM geofence_zones
        WHERE type = 'plant'
          AND UPPER(TRIM(geofence_name)) = 'GASTECH PLANT'
      ) THEN
        RAISE EXCEPTION 'GASTECH PLANT must be classified as a plant geofence';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM trips
        WHERE movement_id = p_movement_id
          AND direction = 'outbound'
          AND status = 'arrived'
      ) THEN
        RAISE EXCEPTION 'Truck must arrive at the customer before completing the dispatch';
      END IF;

      SELECT status INTO v_inbound_status
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
      FOR UPDATE;

      IF NOT FOUND OR v_inbound_status != 'in_transit' THEN
        RAISE EXCEPTION 'Return trip is not in transit';
      END IF;

      PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

      UPDATE trucks
      SET current_loc = 'GASTECH PLANT',
          current_loc_source = 'manual',
          gps_location_lat = lat,
          gps_location_lon = lon
      WHERE id = v_movement.truck_id;

      PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

      UPDATE trips
      SET status = 'arrived',
          arrived = TRUE,
          arrived_at = COALESCE(arrived_at, NOW())
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status = 'in_transit';
    ELSE
      IF UPPER(TRIM(COALESCE(v_truck_gps_loc, ''))) != 'GASTECH PLANT' THEN
        RAISE EXCEPTION 'Truck GPS must confirm arrival at GASTECH PLANT to complete this movement (Current GPS location: %)', v_truck_gps_loc;
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM trips
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status = 'arrived'
      ) THEN
        RAISE EXCEPTION 'Return trip has not arrived at GASTECH PLANT';
      END IF;

      UPDATE trucks
      SET current_loc = v_truck_gps_loc,
          current_loc_source = 'gps'
      WHERE id = v_movement.truck_id;
    END IF;
  ELSE
    IF v_movement.tracking_mode = 'manual' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM geofence_zones
        WHERE type = 'plant'
          AND UPPER(TRIM(geofence_name)) = 'GASTECH PLANT'
      ) THEN
        RAISE EXCEPTION 'GASTECH PLANT must be classified as a plant geofence';
      END IF;

      SELECT status INTO v_inbound_status
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
      FOR UPDATE;

      IF NOT FOUND OR v_inbound_status NOT IN ('in_transit', 'arrived') THEN
        RAISE EXCEPTION 'Return trip is not active';
      END IF;

      PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

      UPDATE trucks
      SET current_loc = 'GASTECH PLANT',
          current_loc_source = 'manual',
          gps_location_lat = lat,
          gps_location_lon = lon
      WHERE id = v_movement.truck_id;

      PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

      UPDATE trips
      SET status = 'arrived',
          arrived = TRUE,
          arrived_at = COALESCE(arrived_at, NOW())
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status = 'in_transit';
    ELSE
      IF NOT EXISTS (
        SELECT 1
        FROM trips
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status = 'arrived'
      ) THEN
        RAISE EXCEPTION 'Inbound return trip has not arrived at GASTECH PLANT';
      END IF;

      IF UPPER(TRIM(COALESCE(v_truck_gps_loc, ''))) != 'GASTECH PLANT' THEN
        RAISE EXCEPTION 'Truck GPS must confirm arrival at GASTECH PLANT to complete this movement (Current GPS location: %)', v_truck_gps_loc;
      END IF;

      UPDATE trucks
      SET current_loc = v_truck_gps_loc,
          current_loc_source = 'gps'
      WHERE id = v_movement.truck_id;
    END IF;
  END IF;

  SELECT origin
  INTO v_inbound_origin
  FROM trips
  WHERE movement_id = p_movement_id
    AND direction = 'inbound'
    AND status = 'arrived'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return trip has not arrived at GASTECH PLANT';
  END IF;

  -- 4. Fetch the customer's geofence name
  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = v_movement.customer_id;

  -- 5. Validate skid_id_in against the location where the return trip began.
  IF v_skid_in_id IS NOT NULL THEN
    SELECT status, current_loc
    INTO v_skid_in_status, v_skid_in_loc
    FROM skids
    WHERE id = v_skid_in_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Returned skid not found';
    END IF;

    IF v_movement.type = 'dispatch' THEN
      IF v_skid_in_status != 'at_customer'
        AND NOT (
          v_skid_in_status = 'in_transit'
          AND v_skid_in_id = v_movement.skid_id_out
        )
      THEN
        RAISE EXCEPTION 'Returned skid must be at a customer site (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
      END IF;
    ELSE
      -- For a pickup, allow 'at_customer' OR 'in_transit' (only if already attached to this pickup)
      IF v_skid_in_status NOT IN ('at_customer', 'in_transit') THEN
        RAISE EXCEPTION 'Returned skid must be at a customer site or in transit on this pickup (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
      END IF;

      IF v_skid_in_status = 'in_transit' AND v_movement.skid_id_in IS DISTINCT FROM v_skid_in_id THEN
        RAISE EXCEPTION 'Returned skid is currently in transit on another movement';
      END IF;
    END IF;

    IF (v_movement.type = 'dispatch' OR v_skid_in_status = 'at_customer')
      AND UPPER(TRIM(v_skid_in_loc)) IS DISTINCT FROM UPPER(TRIM(v_inbound_origin))
    THEN
      RAISE EXCEPTION 'Returned skid is recorded at %, but the truck returned from %', v_skid_in_loc, v_inbound_origin;
    END IF;
  END IF;


  -- 6. Update Skid Locations & Statuses
  IF v_movement.type = 'dispatch' THEN
    IF v_skid_in_id IS NOT NULL AND v_skid_in_id = v_movement.skid_id_out THEN
      UPDATE skids
      SET status = 'available',
          current_loc = 'GASTECH PLANT'
      WHERE id = v_movement.skid_id_out;
    ELSE
      UPDATE skids
      SET status = 'at_customer',
          current_loc = COALESCE(v_customer_geofence, 'AT CUSTOMER')
      WHERE id = v_movement.skid_id_out;

      IF v_skid_in_id IS NOT NULL THEN
        UPDATE skids
        SET status = 'available',
            current_loc = 'GASTECH PLANT'
        WHERE id = v_skid_in_id;
      END IF;
    END IF;
  ELSE
    -- Movement type is 'pickup': mark the picked-up skid available at GASTECH PLANT
    IF v_skid_in_id IS NOT NULL THEN
      UPDATE skids
      SET status = 'available',
          current_loc = 'GASTECH PLANT'
      WHERE id = v_skid_in_id;
    END IF;
  END IF;

  IF v_skid_in_id IS NOT NULL THEN
    UPDATE skids
    SET state = skid_in_state
    WHERE id = v_skid_in_id;
  END IF;

  -- 7. Close out any remaining in_transit trip legs
  UPDATE trips
  SET status = 'arrived',
      arrived = TRUE,
      arrived_at = COALESCE(arrived_at, NOW())
  WHERE movement_id = p_movement_id
    AND status = 'in_transit';

  -- 8. Mark movement as completed and reset truck to available
  UPDATE movements
  SET status = 'completed',
      closed_at = NOW(),
      skid_id_in = v_skid_in_id,
      skid_in_state = CASE WHEN v_skid_in_id IS NOT NULL THEN $4 ELSE NULL END,
      completion_note = v_final_note
  WHERE id = p_movement_id;

  UPDATE trucks
  SET status = 'available'
  WHERE id = v_movement.truck_id;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS create_dispatch(UUID, UUID, UUID, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS create_dispatch(UUID, UUID, UUID, TEXT);

CREATE OR REPLACE FUNCTION create_dispatch(
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_out UUID,
  p_note TEXT DEFAULT NULL,
  p_tracking_mode tracking_mode DEFAULT 'live'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_status truck_status;
  v_truck_loc VARCHAR;
  v_truck_gps_loc VARCHAR;
  v_skid_status skid_status;
  v_skid_state skid_state;
  v_skid_loc VARCHAR;
  v_skid_customer_id UUID;
  v_customer_geofence VARCHAR;
  v_movement_id UUID;
BEGIN
  -- 1. Lock and validate the truck
  SELECT status, current_loc, gps_current_loc
  INTO v_truck_status, v_truck_loc, v_truck_gps_loc
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  -- 2. Lock and validate the outgoing skid
  SELECT status, state, current_loc, customer_id
  INTO v_skid_status, v_skid_state, v_skid_loc, v_skid_customer_id
  FROM skids
  WHERE id = p_skid_id_out
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outgoing skid not found';
  END IF;

  IF v_skid_customer_id IS NOT NULL THEN
    RAISE EXCEPTION 'Customer-owned skids are not eligible for company dispatch';
  END IF;

  -- 3. Prevent reuse of a truck or skid in another active dispatch
  IF EXISTS (
    SELECT 1
    FROM movements
    WHERE status = 'in_progress'
      AND truck_id = p_truck_id
  ) THEN
    RAISE EXCEPTION 'Truck is already assigned to an active dispatch';
  END IF;

  IF v_truck_status = 'maintenance' THEN
    RAISE EXCEPTION 'Truck is in maintenance';
  END IF;

  IF p_tracking_mode = 'live' THEN
    IF v_truck_gps_loc IS NULL OR NOT EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'plant'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_gps_loc))
    ) THEN
      RAISE EXCEPTION 'Truck GPS must be at a geofence classified as a plant for live tracking (Current GPS location: %)', v_truck_gps_loc;
    END IF;

    v_truck_loc := v_truck_gps_loc;
  END IF;

  IF v_skid_status = 'maintenance' THEN
    RAISE EXCEPTION 'Skid is in maintenance';
  END IF;

  IF v_skid_status = 'in_transit' THEN
    RAISE EXCEPTION 'Skid is already in transit';
  END IF;

  IF v_skid_state != 'loaded' THEN
    RAISE EXCEPTION 'Skid must be loaded before dispatch (Current state: %)', v_skid_state;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'plant'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_skid_loc))
  ) THEN
    RAISE EXCEPTION 'Skid must be at a geofence classified as a plant (Current location: %)', v_skid_loc;
  END IF;

  -- 4. Fetch and validate the customer geofence for the outbound destination
  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'customer'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Customer geofence must be classified as a customer geofence';
  END IF;

  UPDATE trucks
  SET current_loc = CASE
        WHEN p_tracking_mode = 'live' THEN v_truck_loc
        ELSE current_loc
      END,
      current_loc_source = CASE
        WHEN p_tracking_mode = 'live' THEN 'gps'::truck_location_source
        ELSE 'manual'::truck_location_source
      END,
      gps_location_lat = CASE
        WHEN p_tracking_mode = 'manual' THEN lat
        ELSE gps_location_lat
      END,
      gps_location_lon = CASE
        WHEN p_tracking_mode = 'manual' THEN lon
        ELSE gps_location_lon
      END
  WHERE id = p_truck_id;

  -- 5. Create the parent movement record
  INSERT INTO movements (
    type,
    status,
    tracking_mode,
    truck_id,
    customer_id,
    skid_id_out,
    note
  ) VALUES (
    'dispatch',
    'in_progress',
    p_tracking_mode,
    p_truck_id,
    p_customer_id,
    p_skid_id_out,
    NULLIF(p_note, '')
  )
  RETURNING id INTO v_movement_id;

  -- 6. Automatically create the 'outbound' trip leg
  INSERT INTO trips (
    movement_id,
    status,
    direction,
    origin,
    destination,
    skid_origin,
    arrived
  ) VALUES (
    v_movement_id,
    'in_transit',
    'outbound',
    v_truck_loc,
    COALESCE(v_customer_geofence, 'CUSTOMER SITE'),
    v_skid_loc,
    FALSE
  );

  -- 7. Update truck and outgoing skid statuses to 'in_transit'
  UPDATE trucks
  SET status = 'in_transit'
  WHERE id = p_truck_id;

  IF p_tracking_mode = 'live' THEN
    UPDATE skids
    SET status = 'in_transit',
        current_loc = v_truck_loc
    WHERE id = p_skid_id_out;
  ELSE
    UPDATE skids
    SET status = 'in_transit'
    WHERE id = p_skid_id_out;
  END IF;

  RETURN v_movement_id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION create_pickup(
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_in UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_force_override BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_customer_id UUID;
  v_truck_status truck_status;
  v_truck_location_source truck_location_source;
  v_tracking_mode tracking_mode;
  v_truck_loc VARCHAR;
  v_customer_geofence VARCHAR;
  v_skid_status skid_status;
  v_skid_loc VARCHAR;
  v_final_note TEXT;
  v_movement_id UUID;
BEGIN
  -- 1. Lock and validate the truck
  SELECT status, current_loc, current_loc_source
  INTO v_truck_status, v_truck_loc, v_truck_location_source
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  IF v_truck_status = 'maintenance' THEN
    RAISE EXCEPTION 'Truck is in maintenance';
  END IF;

  IF v_truck_loc IS NULL OR TRIM(v_truck_loc) = ''
    OR UPPER(TRIM(v_truck_loc)) = 'PENDING'
  THEN
    RAISE EXCEPTION 'Truck does not have a known location for its return trip';
  END IF;

  v_tracking_mode := CASE
    WHEN v_truck_location_source = 'manual' THEN 'manual'::tracking_mode
    ELSE 'live'::tracking_mode
  END;

  IF EXISTS (
    SELECT 1
    FROM movements
    WHERE truck_id = p_truck_id
      AND status = 'in_progress'
  ) THEN
    RAISE EXCEPTION 'Truck already has an active movement';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'plant'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
  ) THEN
    RAISE EXCEPTION 'Truck is already at a plant';
  END IF;

  -- Associate the return with its customer when the truck is at one.
  IF p_customer_id IS NULL THEN
    SELECT id, geofence_name
    INTO v_customer_id, v_customer_geofence
    FROM customers
    WHERE UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    LIMIT 1;
  ELSE
    SELECT id, geofence_name
    INTO v_customer_id, v_customer_geofence
    FROM customers
    WHERE id = p_customer_id;

    IF NOT FOUND OR v_customer_geofence IS NULL THEN
      RAISE EXCEPTION 'Customer not found or has no geofence';
    END IF;

    IF NOT p_force_override
      AND UPPER(TRIM(v_truck_loc)) IS DISTINCT FROM UPPER(TRIM(v_customer_geofence))
    THEN
      RAISE EXCEPTION 'Truck location (%) does not match customer site (%)', v_truck_loc, v_customer_geofence;
    END IF;
  END IF;

  -- 3. Validate skid_id_in if already known at pickup time
  IF p_skid_id_in IS NOT NULL THEN
    SELECT status, current_loc
    INTO v_skid_status, v_skid_loc
    FROM skids
    WHERE id = p_skid_id_in
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pickup skid not found';
    END IF;

    IF v_skid_status != 'at_customer' THEN
      RAISE EXCEPTION 'Skid must be at a customer site for pickup (Current status: %)', v_skid_status;
    END IF;

    IF NOT p_force_override
      AND UPPER(TRIM(v_skid_loc)) IS DISTINCT FROM UPPER(TRIM(v_truck_loc))
    THEN
      RAISE EXCEPTION 'Skid is recorded at %, not at the truck location (%)', v_skid_loc, v_truck_loc;
    END IF;
  END IF;

  -- 4. Tag note if sensor override was used
  v_final_note := p_note;
  IF p_force_override
    AND v_customer_id IS NOT NULL
    AND UPPER(TRIM(v_truck_loc)) IS DISTINCT FROM UPPER(TRIM(v_customer_geofence))
  THEN
    v_final_note := TRIM(COALESCE(p_note, '') || ' [Manual Pickup Sensor Override]');
  END IF;

  -- 5. Create the 'pickup' movement
  INSERT INTO movements (
    type,
    status,
    tracking_mode,
    truck_id,
    customer_id,
    skid_id_in,
    note
  ) VALUES (
    'pickup',
    'in_progress',
    v_tracking_mode,
    p_truck_id,
    v_customer_id,
    p_skid_id_in,
    NULLIF(v_final_note, '')
  )
  RETURNING id INTO v_movement_id;

  -- 6. Create the 'inbound' trip leg directly
  INSERT INTO trips (
    movement_id,
    status,
    direction,
    origin,
    destination,
    skid_origin,
    arrived
  ) VALUES (
    v_movement_id,
    'in_transit',
    'inbound',
    v_truck_loc,
    'GASTECH PLANT',
    v_skid_loc,
    FALSE
  );

  -- 7. Mark truck (and skid, if provided) as 'in_transit'
  UPDATE trucks
  SET status = 'in_transit'
  WHERE id = p_truck_id;

  IF p_skid_id_in IS NOT NULL THEN
    UPDATE skids
    SET status = 'in_transit',
        current_loc = v_truck_loc
    WHERE id = p_skid_id_in;
  END IF;

  RETURN v_movement_id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION create_service_or_others(
  p_type movement_type,
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_out UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_tracking_mode tracking_mode DEFAULT 'live'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_status truck_status;
  v_skid_status skid_status;
  v_customer_geofence VARCHAR;
  v_movement_id UUID;
BEGIN
  IF p_type NOT IN ('service', 'others') THEN
    RAISE EXCEPTION 'Movement type must be service or others';
  END IF;

  IF p_note IS NULL OR TRIM(p_note) = '' THEN
    RAISE EXCEPTION 'Note is required for service movements';
  END IF;

  SELECT status
  INTO v_truck_status
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  IF v_truck_status != 'maintenance' THEN
    RAISE EXCEPTION 'Truck must be in maintenance for service movements';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM movements
    WHERE status = 'in_progress'
      AND truck_id = p_truck_id
  ) THEN
    RAISE EXCEPTION 'Truck is already assigned to an active movement';
  END IF;

  IF p_skid_id_out IS NOT NULL THEN
    SELECT status
    INTO v_skid_status
    FROM skids
    WHERE id = p_skid_id_out
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Skid not found';
    END IF;

    IF v_skid_status != 'maintenance' THEN
      RAISE EXCEPTION 'Skid must be in maintenance for service movements';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM movements
      WHERE status = 'in_progress'
        AND (skid_id_out = p_skid_id_out OR skid_id_in = p_skid_id_out)
    ) THEN
      RAISE EXCEPTION 'Skid is already assigned to an active movement';
    END IF;
  END IF;

  SELECT geofence_name
  INTO v_customer_geofence
  FROM customers
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'service'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Customer geofence must be classified as a service geofence';
  END IF;

  INSERT INTO movements (
    type,
    status,
    tracking_mode,
    truck_id,
    customer_id,
    skid_id_out,
    note
  ) VALUES (
    p_type,
    'in_progress',
    p_tracking_mode,
    p_truck_id,
    p_customer_id,
    p_skid_id_out,
    TRIM(p_note)
  )
  RETURNING id INTO v_movement_id;

  RETURN v_movement_id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION dispatch_customer_skid_loading(p_loading_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_loading customer_skid_loadings%ROWTYPE;
BEGIN
  SELECT * INTO v_loading
  FROM customer_skid_loadings
  WHERE id = p_loading_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer skid loading not found'
      USING ERRCODE = 'P1001';
  END IF;

  IF v_loading.dispatched_at IS NOT NULL THEN
    RAISE EXCEPTION 'Customer skid loading has already been dispatched'
      USING ERRCODE = 'P1002';
  END IF;

  IF v_loading.state <> 'loaded' THEN
    RAISE EXCEPTION 'Customer skid must be loaded before it can be dispatched'
      USING ERRCODE = 'P1003';
  END IF;

  UPDATE customer_skid_loadings
  SET dispatched_at = NOW()
  WHERE id = p_loading_id;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS manual_dispatch_action(UUID, TEXT, UUID, TEXT);
DROP FUNCTION IF EXISTS manual_dispatch_action(UUID, TEXT);

CREATE OR REPLACE FUNCTION manual_dispatch_action(
  p_movement_id UUID,
  p_action TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_customer_geofence VARCHAR;
  v_truck_loc VARCHAR;
  v_trip_status trip_status;
  v_skid_origin VARCHAR;
BEGIN
  SELECT * INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.type != 'dispatch' OR v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Manual actions require an in-progress dispatch';
  END IF;

  IF v_movement.tracking_mode != 'manual' THEN
    RAISE EXCEPTION 'Manual actions are only available for manual dispatches';
  END IF;

  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = v_movement.customer_id;

  IF NOT FOUND OR v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'customer'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Dispatch customer must have a geofence classified as a customer';
  END IF;

  IF p_action = 'arrived_customer' THEN
    SELECT status INTO v_trip_status
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'outbound'
    FOR UPDATE;

    IF NOT FOUND OR v_trip_status != 'in_transit' THEN
      RAISE EXCEPTION 'Outbound trip is not in transit';
    END IF;

    UPDATE trips
    SET status = 'arrived',
        arrived = TRUE,
        arrived_at = COALESCE(arrived_at, NOW())
    WHERE movement_id = p_movement_id
      AND direction = 'outbound';

    PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

    UPDATE trucks
    SET current_loc = v_customer_geofence,
        current_loc_source = 'manual',
        gps_location_lat = lat,
        gps_location_lon = lon,
        status = 'at_customer'
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

    UPDATE skids
    SET current_loc = v_customer_geofence,
        status = 'at_customer'
    WHERE id = v_movement.skid_id_out;

  ELSIF p_action = 'returning' THEN
    SELECT current_loc
    INTO v_truck_loc
    FROM trucks
    WHERE id = v_movement.truck_id
    FOR UPDATE;

    SELECT status INTO v_trip_status
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'outbound'
    FOR UPDATE;

    IF NOT FOUND OR v_trip_status != 'arrived' THEN
      RAISE EXCEPTION 'Truck must arrive at the customer before starting the return trip';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
    ) THEN
      RAISE EXCEPTION 'An inbound trip is already active or has arrived';
    END IF;

    SELECT current_loc
    INTO v_skid_origin
    FROM skids
    WHERE id = v_movement.skid_id_out
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Dispatch skid not found';
    END IF;

    INSERT INTO trips (
      movement_id,
      status,
      direction,
      origin,
      destination,
      skid_origin,
      arrived
    ) VALUES (
      p_movement_id,
      'in_transit',
      'inbound',
      v_truck_loc,
      'GASTECH PLANT',
      v_skid_origin,
      FALSE
    );

    UPDATE trucks
    SET status = 'in_transit'
    WHERE id = v_movement.truck_id;

  ELSE
    RAISE EXCEPTION 'Unsupported manual dispatch action: %', p_action;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION restart_trip(
  p_cancelled_trip_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement_id UUID;
  v_movement movements%ROWTYPE;
  v_cancelled_trip trips%ROWTYPE;
  v_truck_loc VARCHAR;
  v_truck_status truck_status;
  v_skid_id UUID;
  v_skid_loc VARCHAR;
  v_skid_status skid_status;
  v_restarted_trip_id UUID;
BEGIN
  SELECT movement_id
  INTO v_movement_id
  FROM trips
  WHERE id = p_cancelled_trip_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  SELECT *
  INTO v_movement
  FROM movements
  WHERE id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Only an in-progress movement can restart a trip';
  END IF;

  SELECT *
  INTO v_cancelled_trip
  FROM trips
  WHERE id = p_cancelled_trip_id
    AND movement_id = v_movement_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF v_cancelled_trip.status != 'cancelled' THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF v_cancelled_trip.direction != 'inbound' THEN
    RAISE EXCEPTION 'Only a cancelled inbound trip can be restarted';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM trips
    WHERE movement_id = v_movement_id
      AND direction = v_cancelled_trip.direction
      AND status != 'cancelled'
  ) THEN
    RAISE EXCEPTION 'An inbound trip is already active or has arrived';
  END IF;

  SELECT current_loc, status
  INTO v_truck_loc, v_truck_status
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  IF v_truck_status = 'maintenance' THEN
    RAISE EXCEPTION 'Truck is in maintenance';
  END IF;

  SELECT *
  INTO v_cancelled_trip
  FROM trips
  WHERE id = p_cancelled_trip_id
    AND movement_id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF v_cancelled_trip.status != 'cancelled' THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF UPPER(TRIM(v_truck_loc)) != UPPER(TRIM(v_cancelled_trip.origin)) THEN
    RAISE EXCEPTION 'Truck location no longer matches the cancelled trip origin';
  END IF;

  v_skid_id := COALESCE(v_movement.skid_id_out, v_movement.skid_id_in);

  IF v_skid_id IS NOT NULL THEN
    SELECT current_loc, status
    INTO v_skid_loc, v_skid_status
    FROM skids
    WHERE id = v_skid_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Movement skid not found';
    END IF;

    IF v_skid_status = 'maintenance' THEN
      RAISE EXCEPTION 'Skid is in maintenance';
    END IF;
  END IF;

  UPDATE trips
  SET status = 'in_transit',
      skid_origin = v_skid_loc,
      arrived = FALSE,
      arrived_at = NULL,
      gps_arrived_at = NULL
  WHERE id = p_cancelled_trip_id
    AND movement_id = v_movement_id
  RETURNING id INTO v_restarted_trip_id;

  UPDATE trucks
  SET status = 'in_transit'
  WHERE id = v_movement.truck_id;

  IF v_skid_id IS NOT NULL AND v_movement.type = 'pickup' THEN
    UPDATE skids
    SET status = 'in_transit'
    WHERE id = v_skid_id;
  END IF;

  RETURN v_restarted_trip_id;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS switch_dispatch_tracking_mode(UUID, tracking_mode);

CREATE OR REPLACE FUNCTION switch_dispatch_tracking_mode(
  p_movement_id UUID,
  p_tracking_mode tracking_mode
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_truck_loc VARCHAR;
  v_location_updated_at TIMESTAMPTZ;
  v_customer_geofence VARCHAR;
  v_outbound_status trip_status;
  v_outbound_gps_arrived_at TIMESTAMPTZ;
  v_inbound_status trip_status;
  v_inbound_gps_arrived_at TIMESTAMPTZ;
  v_at_customer BOOLEAN;
  v_at_plant BOOLEAN;
  v_skid_origin VARCHAR;
BEGIN
  SELECT * INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.type NOT IN ('dispatch', 'pickup')
    OR v_movement.status != 'in_progress'
  THEN
    RAISE EXCEPTION 'Tracking mode can only be changed on an in-progress dispatch or return trip';
  END IF;

  IF v_movement.tracking_mode = p_tracking_mode THEN
    RETURN;
  END IF;

  SELECT gps_current_loc, location_updated_at
  INTO v_truck_loc, v_location_updated_at
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  IF p_tracking_mode = 'live' THEN
    IF v_location_updated_at IS NULL
      OR v_location_updated_at < NOW() - INTERVAL '5 minutes'
    THEN
      RAISE EXCEPTION 'Latest GPS location is older than 5 minutes. Wait for a location sync before switching to live tracking';
    END IF;

    IF v_truck_loc IS NULL OR TRIM(v_truck_loc) = ''
      OR UPPER(TRIM(v_truck_loc)) = 'PENDING'
    THEN
      RAISE EXCEPTION 'A current GPS location is not available. Wait for a location sync before switching to live tracking';
    END IF;

    IF v_movement.type = 'pickup' THEN
      SELECT status, gps_arrived_at
      INTO v_inbound_status, v_inbound_gps_arrived_at
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Return trip not found';
      END IF;

      v_at_plant := UPPER(TRIM(v_truck_loc)) = 'GASTECH PLANT';
      v_inbound_gps_arrived_at := CASE
        WHEN v_at_plant THEN COALESCE(
          v_inbound_gps_arrived_at,
          v_location_updated_at,
          NOW()
        )
        ELSE NULL
      END;

      PERFORM set_config(
        'app.dispatch_tracking_mode_reconcile_location_update',
        'true',
        TRUE
      );

      UPDATE movements
      SET tracking_mode = 'live'
      WHERE id = p_movement_id;

      UPDATE trucks
      SET current_loc = v_truck_loc,
          current_loc_source = 'gps'
      WHERE id = v_movement.truck_id;

      PERFORM set_config(
        'app.dispatch_tracking_mode_reconcile_location_update',
        'false',
        TRUE
      );

      IF v_at_plant THEN
        UPDATE trips
        SET status = 'arrived',
            arrived = TRUE,
            arrived_at = COALESCE(v_inbound_gps_arrived_at, arrived_at),
            gps_arrived_at = v_inbound_gps_arrived_at
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status != 'cancelled';
      ELSE
        UPDATE trips
        SET status = 'in_transit',
            arrived = FALSE,
            arrived_at = NULL,
            gps_arrived_at = NULL
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status != 'cancelled';
      END IF;

      UPDATE trucks
      SET status = 'in_transit'
      WHERE id = v_movement.truck_id;

      UPDATE skids
      SET current_loc = v_truck_loc,
          status = 'in_transit'
      WHERE id = COALESCE(v_movement.skid_id_out, v_movement.skid_id_in)
        AND status = 'in_transit';

      RETURN;
    END IF;

    SELECT geofence_name INTO v_customer_geofence
    FROM customers
    WHERE id = v_movement.customer_id;

    IF NOT FOUND OR v_customer_geofence IS NULL THEN
      RAISE EXCEPTION 'Dispatch customer geofence is not available';
    END IF;

    SELECT status, gps_arrived_at
    INTO v_outbound_status, v_outbound_gps_arrived_at
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'outbound'
      AND status != 'cancelled'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Outbound trip not found';
    END IF;

    SELECT status, gps_arrived_at
    INTO v_inbound_status, v_inbound_gps_arrived_at
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'inbound'
      AND status != 'cancelled'
    FOR UPDATE;

    v_at_customer :=
      UPPER(TRIM(v_truck_loc)) = UPPER(TRIM(v_customer_geofence));
    v_at_plant := UPPER(TRIM(v_truck_loc)) = 'GASTECH PLANT';

    IF v_at_customer THEN
      v_outbound_gps_arrived_at := COALESCE(
        v_outbound_gps_arrived_at,
        v_location_updated_at,
        NOW()
      );
      UPDATE trips
      SET gps_arrived_at = v_outbound_gps_arrived_at
      WHERE movement_id = p_movement_id
        AND direction = 'outbound'
        AND status != 'cancelled';
    END IF;

    IF v_at_plant AND v_inbound_status IS NOT NULL THEN
      v_inbound_gps_arrived_at := COALESCE(
        v_inbound_gps_arrived_at,
        v_location_updated_at,
        NOW()
      );
      UPDATE trips
      SET gps_arrived_at = v_inbound_gps_arrived_at
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled';
    END IF;

    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'true',
      TRUE
    );

    UPDATE movements
    SET tracking_mode = 'live'
    WHERE id = p_movement_id;

    UPDATE trucks
    SET current_loc = v_truck_loc,
        current_loc_source = 'gps'
    WHERE id = v_movement.truck_id;

    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'false',
      TRUE
    );

    IF v_outbound_gps_arrived_at IS NULL THEN
      UPDATE trips
      SET status = 'in_transit',
          arrived = FALSE,
          arrived_at = NULL
      WHERE movement_id = p_movement_id
        AND direction = 'outbound'
        AND status != 'cancelled';

      DELETE FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound';

      UPDATE trucks
      SET status = CASE
        WHEN v_at_customer THEN 'at_customer'::truck_status
        ELSE 'in_transit'::truck_status
      END
      WHERE id = v_movement.truck_id;

      IF v_outbound_status = 'arrived' THEN
        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      ELSE
        UPDATE skids
        SET current_loc = v_truck_loc,
            status = CASE
              WHEN v_at_customer THEN 'at_customer'::skid_status
              ELSE 'in_transit'::skid_status
            END
        WHERE id = v_movement.skid_id_out
          AND status = 'in_transit';
      END IF;
    ELSE
      UPDATE trips
      SET status = 'arrived',
          arrived = TRUE,
          arrived_at = COALESCE(v_outbound_gps_arrived_at, arrived_at)
      WHERE movement_id = p_movement_id
        AND direction = 'outbound'
        AND status != 'cancelled';

      IF v_inbound_status IS NOT NULL THEN
        IF v_inbound_gps_arrived_at IS NOT NULL THEN
          UPDATE trips
          SET status = 'arrived',
              arrived = TRUE,
              arrived_at = COALESCE(v_inbound_gps_arrived_at, arrived_at)
          WHERE movement_id = p_movement_id
            AND direction = 'inbound'
            AND status != 'cancelled';
        ELSE
          UPDATE trips
          SET status = 'in_transit',
              arrived = FALSE,
              arrived_at = NULL
          WHERE movement_id = p_movement_id
            AND direction = 'inbound'
            AND status != 'cancelled';
        END IF;

        UPDATE trucks
        SET status = 'in_transit'
        WHERE id = v_movement.truck_id;

        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      ELSIF v_at_customer THEN
        UPDATE trucks
        SET status = 'at_customer'
        WHERE id = v_movement.truck_id;

        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      ELSE
        SELECT current_loc
        INTO v_skid_origin
        FROM skids
        WHERE id = v_movement.skid_id_out
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Dispatch skid not found';
        END IF;

        INSERT INTO trips (
          movement_id,
          status,
          direction,
          origin,
          destination,
          skid_origin,
          arrived,
          arrived_at,
          gps_arrived_at
        ) VALUES (
          p_movement_id,
          CASE
            WHEN v_at_plant THEN 'arrived'::trip_status
            ELSE 'in_transit'::trip_status
          END,
          'inbound',
          v_customer_geofence,
          'GASTECH PLANT',
          v_skid_origin,
          v_at_plant,
          CASE WHEN v_at_plant THEN v_location_updated_at END,
          CASE WHEN v_at_plant THEN v_location_updated_at END
        )
        ON CONFLICT (movement_id, direction)
          WHERE status != 'cancelled'
          DO NOTHING;

        UPDATE trucks
        SET status = 'in_transit'
        WHERE id = v_movement.truck_id;

        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      END IF;
    END IF;
  ELSE
    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'true',
      TRUE
    );

    UPDATE movements
    SET tracking_mode = p_tracking_mode
    WHERE id = p_movement_id;

    UPDATE trucks
    SET current_loc_source = 'manual',
        gps_location_lat = lat,
        gps_location_lon = lon
    WHERE id = v_movement.truck_id;

    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'false',
      TRUE
    );
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION handle_truck_location_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement_id UUID;
  v_movement_type movement_type;
  v_tracking_mode tracking_mode;
  v_active_skid_id UUID;
  v_skid_origin VARCHAR;
  v_customer_geofence VARCHAR;
BEGIN
  IF current_setting(
    'app.dispatch_tracking_mode_reconcile_location_update',
    TRUE
  ) = 'true' THEN
    RETURN NEW;
  END IF;

  IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
    AND current_setting('app.trip_cancellation_location_update', TRUE) = 'true'
  THEN
    RETURN NEW;
  END IF;

  IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
    OR NEW.gps_current_loc IS DISTINCT FROM OLD.gps_current_loc
    OR NEW.current_loc_source IS DISTINCT FROM OLD.current_loc_source
  THEN
    SELECT m.id, m.type, m.tracking_mode, COALESCE(m.skid_id_out, m.skid_id_in), c.geofence_name
    INTO v_movement_id, v_movement_type, v_tracking_mode, v_active_skid_id, v_customer_geofence
    FROM movements m
    LEFT JOIN customers c ON c.id = m.customer_id
    WHERE m.truck_id = NEW.id
      AND m.type IN ('dispatch', 'pickup')
      AND m.status = 'in_progress'
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN NEW;
    END IF;

    -- Retain arrival evidence even while manual tracking controls the displayed location.
    IF NEW.gps_current_loc IS NOT NULL THEN
      UPDATE trips
      SET gps_arrived_at = COALESCE(
        gps_arrived_at,
        NEW.location_updated_at,
        NOW()
      )
      WHERE movement_id = v_movement_id
        AND status != 'cancelled'
        AND UPPER(TRIM(destination)) = UPPER(TRIM(NEW.gps_current_loc));
    END IF;

    IF v_tracking_mode = 'manual' THEN
      IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
        AND current_setting('app.manual_dispatch_location_update', TRUE) IS DISTINCT FROM 'true'
      THEN
        NEW.current_loc := OLD.current_loc;
      END IF;
      IF NEW.current_loc_source IS DISTINCT FROM OLD.current_loc_source
        AND current_setting('app.manual_dispatch_location_update', TRUE) IS DISTINCT FROM 'true'
        AND current_setting('app.trip_cancellation_location_update', TRUE) IS DISTINCT FROM 'true'
      THEN
        NEW.current_loc_source := OLD.current_loc_source;
      END IF;
      RETURN NEW;
    END IF;

    IF TRIM(NEW.current_loc) IS NOT DISTINCT FROM TRIM(OLD.current_loc) THEN
      RETURN NEW;
    END IF;

    IF NEW.status IN ('in_transit', 'at_customer') THEN
      -- Outbound arrival & inbound creation only apply to full roundtrip dispatches
      IF v_movement_type = 'dispatch' THEN
        IF TRIM(NEW.current_loc) = TRIM(v_customer_geofence) THEN
          NEW.status := 'at_customer';

          UPDATE trips
          SET status = 'arrived',
              arrived = TRUE,
              arrived_at = COALESCE(arrived_at, NOW())
          WHERE movement_id = v_movement_id
            AND direction = 'outbound'
            AND status = 'in_transit';

        ELSIF OLD.status = 'at_customer' AND TRIM(NEW.current_loc) != TRIM(v_customer_geofence) THEN
          NEW.status := 'in_transit';

          IF v_active_skid_id IS NOT NULL THEN
            SELECT current_loc
            INTO v_skid_origin
            FROM skids
            WHERE id = v_active_skid_id
            FOR UPDATE;
          END IF;

          INSERT INTO trips (
            movement_id,
            status,
            direction,
            origin,
            destination,
            skid_origin,
            arrived
          ) VALUES (
            v_movement_id,
            'in_transit',
            'inbound',
            OLD.current_loc,
            'GASTECH PLANT',
            v_skid_origin,
            FALSE
          )
          ON CONFLICT (movement_id, direction)
            WHERE status != 'cancelled'
            DO NOTHING;
        END IF;
      END IF;

      -- Inbound arrival at GASTECH PLANT applies to BOTH 'dispatch' and 'pickup'
      IF TRIM(NEW.current_loc) = 'GASTECH PLANT' THEN
        UPDATE trips
        SET status = 'arrived',
            arrived = TRUE,
            arrived_at = COALESCE(arrived_at, NOW())
        WHERE movement_id = v_movement_id
          AND direction = 'inbound'
          AND status = 'in_transit';
      END IF;

      -- Record an outbound dispatch arrival on both the truck and its skid.
      IF v_active_skid_id IS NOT NULL THEN
        IF v_movement_type = 'dispatch' THEN
          IF TRIM(NEW.current_loc) = TRIM(v_customer_geofence) THEN
            UPDATE skids
            SET current_loc = v_customer_geofence,
                status = 'at_customer'
            WHERE id = v_active_skid_id
              AND status = 'in_transit';
          ELSIF EXISTS (
            SELECT 1
            FROM trips
            WHERE movement_id = v_movement_id
              AND direction = 'outbound'
              AND status = 'in_transit'
          ) THEN
            UPDATE skids
            SET current_loc = NEW.current_loc
            WHERE id = v_active_skid_id
              AND status = 'in_transit';
          END IF;
        ELSE
          UPDATE skids
          SET current_loc = NEW.current_loc
          WHERE id = v_active_skid_id
            AND status = 'in_transit';
        END IF;
      END IF;
    END IF;

  END IF;

  RETURN NEW;
END;
$$;


-- Attach the trigger to the trucks table
DROP TRIGGER IF EXISTS trg_truck_location_update ON trucks;

CREATE TRIGGER trg_truck_location_update
BEFORE UPDATE OF current_loc, current_loc_source, gps_current_loc ON trucks
FOR EACH ROW
EXECUTE FUNCTION handle_truck_location_update();

--> statement-breakpoint
DROP FUNCTION IF EXISTS cancel_dispatch(UUID, TEXT);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cancel_movement(
  p_movement_id UUID,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_truck_loc VARCHAR;
  v_reason TEXT;
BEGIN
  v_reason := NULLIF(TRIM(p_reason), '');

  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required';
  END IF;

  IF LENGTH(v_reason) > 500 THEN
    RAISE EXCEPTION 'Cancellation reason must be 500 characters or fewer';
  END IF;

  SELECT *
  INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Only an in-progress movement can be cancelled';
  END IF;

  SELECT current_loc
  INTO v_truck_loc
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  PERFORM 1
  FROM skids
  WHERE id IN (v_movement.skid_id_out, v_movement.skid_id_in)
  ORDER BY id
  FOR UPDATE;

  UPDATE movements
  SET status = 'cancelled',
      closed_at = NOW(),
      cancellation_reason = v_reason
  WHERE id = p_movement_id;

  UPDATE trips
  SET status = 'cancelled'
  WHERE movement_id = p_movement_id
    AND status = 'in_transit';

  UPDATE trucks
  SET status = CASE
    WHEN trucks.status = 'maintenance' THEN 'maintenance'::truck_status
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'plant'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) THEN 'available'::truck_status
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'customer'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) THEN 'at_customer'::truck_status
    ELSE 'standby'::truck_status
  END
  WHERE id = v_movement.truck_id;

  UPDATE skids
  SET status = CASE
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'customer'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(skids.current_loc))
    ) THEN 'at_customer'::skid_status
    WHEN current_loc IS NOT NULL
      AND TRIM(current_loc) != ''
      AND UPPER(TRIM(current_loc)) != 'PENDING'
    THEN 'available'::skid_status
    ELSE status
  END
  WHERE id IN (v_movement.skid_id_out, v_movement.skid_id_in)
    AND status = 'in_transit';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cancel_trip(
  p_trip_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement_id UUID;
  v_movement movements%ROWTYPE;
  v_trip trips%ROWTYPE;
  v_skid_id UUID;
BEGIN
  SELECT movement_id
  INTO v_movement_id
  FROM trips
  WHERE id = p_trip_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  SELECT *
  INTO v_movement
  FROM movements
  WHERE id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Only trips on an in-progress movement can be cancelled';
  END IF;

  PERFORM 1
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  SELECT *
  INTO v_trip
  FROM trips
  WHERE id = p_trip_id
    AND movement_id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  IF v_trip.status != 'in_transit' THEN
    RAISE EXCEPTION 'Only in-transit trips can be cancelled (Current status: %)', v_trip.status;
  END IF;

  v_skid_id := COALESCE(v_movement.skid_id_out, v_movement.skid_id_in);

  IF v_skid_id IS NOT NULL THEN
    PERFORM 1
    FROM skids
    WHERE id = v_skid_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Movement skid not found';
    END IF;

    IF v_trip.skid_origin IS NULL THEN
      RAISE EXCEPTION 'The original skid location is unavailable; this trip cannot be safely cancelled';
    END IF;
  END IF;

  IF v_trip.direction = 'outbound' THEN
    UPDATE movements
    SET status = 'cancelled',
        closed_at = NOW()
    WHERE id = v_movement_id;

    UPDATE trips
    SET status = 'cancelled'
    WHERE movement_id = v_movement_id
      AND status = 'in_transit';

    PERFORM set_config('app.trip_cancellation_location_update', 'true', TRUE);

    UPDATE trucks
    SET current_loc = v_trip.origin,
        current_loc_source = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN 'manual'::truck_location_source
          ELSE 'gps'::truck_location_source
        END,
        gps_location_lat = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lat
          ELSE gps_location_lat
        END,
        gps_location_lon = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lon
          ELSE gps_location_lon
        END,
        status = 'available'
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'false', TRUE);

    IF v_skid_id IS NOT NULL THEN
      UPDATE skids
      SET current_loc = v_trip.skid_origin,
          status = 'available'
      WHERE id = v_skid_id;
    END IF;
  ELSE
    UPDATE trips
    SET status = 'cancelled'
    WHERE id = p_trip_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'true', TRUE);

    UPDATE trucks
    SET current_loc = v_trip.origin,
        current_loc_source = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN 'manual'::truck_location_source
          ELSE 'gps'::truck_location_source
        END,
        gps_location_lat = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lat
          ELSE gps_location_lat
        END,
        gps_location_lon = CASE
          WHEN v_movement.tracking_mode = 'manual' THEN lon
          ELSE gps_location_lon
        END,
        status = 'at_customer'
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'false', TRUE);

    IF v_skid_id IS NOT NULL THEN
      UPDATE skids
      SET current_loc = v_trip.skid_origin,
          status = 'at_customer'
      WHERE id = v_skid_id;
    END IF;
  END IF;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS complete_dispatch(UUID, UUID, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION complete_dispatch(
  p_movement_id UUID,
  p_skid_id_in UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  skid_in_state skid_state DEFAULT 'empty'
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_truck_loc VARCHAR;
  v_truck_gps_loc VARCHAR;
  v_customer_geofence VARCHAR;
  v_skid_in_id UUID;
  v_skid_in_status skid_status;
  v_skid_in_loc VARCHAR;
  v_inbound_origin VARCHAR;
  v_final_note TEXT;
  v_inbound_status trip_status;
BEGIN
  -- 1. Lock and fetch the movement
  SELECT * INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.type NOT IN ('dispatch', 'pickup') THEN
    RAISE EXCEPTION 'This function only completes dispatch or pickup movements';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Movement is already %', v_movement.status;
  END IF;

  -- Use newly passed skid_id_in, or fallback to one already set on create_pickup
  v_skid_in_id := COALESCE(p_skid_id_in, v_movement.skid_id_in);
  v_final_note := COALESCE(
    NULLIF(TRIM(p_note), ''),
    NULLIF(TRIM(v_movement.completion_note), '')
  );

  IF v_skid_in_id IS NULL THEN
    IF v_movement.type = 'pickup' AND v_final_note IS NULL THEN
      RAISE EXCEPTION 'A return note is required when no skid is recorded';
    END IF;

    IF v_movement.type = 'dispatch'
      AND v_final_note IS NULL
      AND NULLIF(TRIM(v_movement.note), '') IS NULL
    THEN
      RAISE EXCEPTION 'A returned skid (skid_id_in) or a completion note is required';
    END IF;
  END IF;

  -- 3. Validate the return arrival. Manual tracking records it at completion;
  -- live tracking must already have recorded it from truck telemetry.
  SELECT current_loc, gps_current_loc
  INTO v_truck_loc, v_truck_gps_loc
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF v_movement.type = 'dispatch' THEN
    IF v_movement.tracking_mode = 'manual' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM geofence_zones
        WHERE type = 'plant'
          AND UPPER(TRIM(geofence_name)) = 'GASTECH PLANT'
      ) THEN
        RAISE EXCEPTION 'GASTECH PLANT must be classified as a plant geofence';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM trips
        WHERE movement_id = p_movement_id
          AND direction = 'outbound'
          AND status = 'arrived'
      ) THEN
        RAISE EXCEPTION 'Truck must arrive at the customer before completing the dispatch';
      END IF;

      SELECT status INTO v_inbound_status
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
      FOR UPDATE;

      IF NOT FOUND OR v_inbound_status != 'in_transit' THEN
        RAISE EXCEPTION 'Return trip is not in transit';
      END IF;

      PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

      UPDATE trucks
      SET current_loc = 'GASTECH PLANT',
          current_loc_source = 'manual',
          gps_location_lat = lat,
          gps_location_lon = lon
      WHERE id = v_movement.truck_id;

      PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

      UPDATE trips
      SET status = 'arrived',
          arrived = TRUE,
          arrived_at = COALESCE(arrived_at, NOW())
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status = 'in_transit';
    ELSE
      IF UPPER(TRIM(COALESCE(v_truck_gps_loc, ''))) != 'GASTECH PLANT' THEN
        RAISE EXCEPTION 'Truck GPS must confirm arrival at GASTECH PLANT to complete this movement (Current GPS location: %)', v_truck_gps_loc;
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM trips
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status = 'arrived'
      ) THEN
        RAISE EXCEPTION 'Return trip has not arrived at GASTECH PLANT';
      END IF;

      UPDATE trucks
      SET current_loc = v_truck_gps_loc,
          current_loc_source = 'gps'
      WHERE id = v_movement.truck_id;
    END IF;
  ELSE
    IF v_movement.tracking_mode = 'manual' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM geofence_zones
        WHERE type = 'plant'
          AND UPPER(TRIM(geofence_name)) = 'GASTECH PLANT'
      ) THEN
        RAISE EXCEPTION 'GASTECH PLANT must be classified as a plant geofence';
      END IF;

      SELECT status INTO v_inbound_status
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
      FOR UPDATE;

      IF NOT FOUND OR v_inbound_status NOT IN ('in_transit', 'arrived') THEN
        RAISE EXCEPTION 'Return trip is not active';
      END IF;

      PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

      UPDATE trucks
      SET current_loc = 'GASTECH PLANT',
          current_loc_source = 'manual',
          gps_location_lat = lat,
          gps_location_lon = lon
      WHERE id = v_movement.truck_id;

      PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

      UPDATE trips
      SET status = 'arrived',
          arrived = TRUE,
          arrived_at = COALESCE(arrived_at, NOW())
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status = 'in_transit';
    ELSE
      IF NOT EXISTS (
        SELECT 1
        FROM trips
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status = 'arrived'
      ) THEN
        RAISE EXCEPTION 'Inbound return trip has not arrived at GASTECH PLANT';
      END IF;

      IF UPPER(TRIM(COALESCE(v_truck_gps_loc, ''))) != 'GASTECH PLANT' THEN
        RAISE EXCEPTION 'Truck GPS must confirm arrival at GASTECH PLANT to complete this movement (Current GPS location: %)', v_truck_gps_loc;
      END IF;

      UPDATE trucks
      SET current_loc = v_truck_gps_loc,
          current_loc_source = 'gps'
      WHERE id = v_movement.truck_id;
    END IF;
  END IF;

  SELECT origin
  INTO v_inbound_origin
  FROM trips
  WHERE movement_id = p_movement_id
    AND direction = 'inbound'
    AND status = 'arrived'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return trip has not arrived at GASTECH PLANT';
  END IF;

  -- 4. Fetch the customer's geofence name
  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = v_movement.customer_id;

  -- 5. Validate skid_id_in against the location where the return trip began.
  IF v_skid_in_id IS NOT NULL THEN
    SELECT status, current_loc
    INTO v_skid_in_status, v_skid_in_loc
    FROM skids
    WHERE id = v_skid_in_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Returned skid not found';
    END IF;

    IF v_movement.type = 'dispatch' THEN
      IF v_skid_in_status != 'at_customer'
        AND NOT (
          v_skid_in_status = 'in_transit'
          AND v_skid_in_id = v_movement.skid_id_out
        )
      THEN
        RAISE EXCEPTION 'Returned skid must be at a customer site (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
      END IF;
    ELSE
      -- For a pickup, allow 'at_customer' OR 'in_transit' (only if already attached to this pickup)
      IF v_skid_in_status NOT IN ('at_customer', 'in_transit') THEN
        RAISE EXCEPTION 'Returned skid must be at a customer site or in transit on this pickup (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
      END IF;

      IF v_skid_in_status = 'in_transit' AND v_movement.skid_id_in IS DISTINCT FROM v_skid_in_id THEN
        RAISE EXCEPTION 'Returned skid is currently in transit on another movement';
      END IF;
    END IF;

    IF (v_movement.type = 'dispatch' OR v_skid_in_status = 'at_customer')
      AND UPPER(TRIM(v_skid_in_loc)) IS DISTINCT FROM UPPER(TRIM(v_inbound_origin))
    THEN
      RAISE EXCEPTION 'Returned skid is recorded at %, but the truck returned from %', v_skid_in_loc, v_inbound_origin;
    END IF;
  END IF;


  -- 6. Update Skid Locations & Statuses
  IF v_movement.type = 'dispatch' THEN
    IF v_skid_in_id IS NOT NULL AND v_skid_in_id = v_movement.skid_id_out THEN
      UPDATE skids
      SET status = 'available',
          current_loc = 'GASTECH PLANT'
      WHERE id = v_movement.skid_id_out;
    ELSE
      UPDATE skids
      SET status = 'at_customer',
          current_loc = COALESCE(v_customer_geofence, 'AT CUSTOMER')
      WHERE id = v_movement.skid_id_out;

      IF v_skid_in_id IS NOT NULL THEN
        UPDATE skids
        SET status = 'available',
            current_loc = 'GASTECH PLANT'
        WHERE id = v_skid_in_id;
      END IF;
    END IF;
  ELSE
    -- Movement type is 'pickup': mark the picked-up skid available at GASTECH PLANT
    IF v_skid_in_id IS NOT NULL THEN
      UPDATE skids
      SET status = 'available',
          current_loc = 'GASTECH PLANT'
      WHERE id = v_skid_in_id;
    END IF;
  END IF;

  IF v_skid_in_id IS NOT NULL THEN
    UPDATE skids
    SET state = skid_in_state
    WHERE id = v_skid_in_id;
  END IF;

  -- 7. Close out any remaining in_transit trip legs
  UPDATE trips
  SET status = 'arrived',
      arrived = TRUE,
      arrived_at = COALESCE(arrived_at, NOW())
  WHERE movement_id = p_movement_id
    AND status = 'in_transit';

  -- 8. Mark movement as completed and reset truck to available
  UPDATE movements
  SET status = 'completed',
      closed_at = NOW(),
      skid_id_in = v_skid_in_id,
      skid_in_state = CASE WHEN v_skid_in_id IS NOT NULL THEN $4 ELSE NULL END,
      completion_note = v_final_note
  WHERE id = p_movement_id;

  UPDATE trucks
  SET status = 'available'
  WHERE id = v_movement.truck_id;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS create_dispatch(UUID, UUID, UUID, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS create_dispatch(UUID, UUID, UUID, TEXT);

CREATE OR REPLACE FUNCTION create_dispatch(
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_out UUID,
  p_note TEXT DEFAULT NULL,
  p_tracking_mode tracking_mode DEFAULT 'live'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_status truck_status;
  v_truck_loc VARCHAR;
  v_truck_gps_loc VARCHAR;
  v_skid_status skid_status;
  v_skid_state skid_state;
  v_skid_loc VARCHAR;
  v_skid_customer_id UUID;
  v_customer_geofence VARCHAR;
  v_movement_id UUID;
BEGIN
  -- 1. Lock and validate the truck
  SELECT status, current_loc, gps_current_loc
  INTO v_truck_status, v_truck_loc, v_truck_gps_loc
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  -- 2. Lock and validate the outgoing skid
  SELECT status, state, current_loc, customer_id
  INTO v_skid_status, v_skid_state, v_skid_loc, v_skid_customer_id
  FROM skids
  WHERE id = p_skid_id_out
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outgoing skid not found';
  END IF;

  IF v_skid_customer_id IS NOT NULL THEN
    RAISE EXCEPTION 'Customer-owned skids are not eligible for company dispatch';
  END IF;

  -- 3. Prevent reuse of a truck or skid in another active dispatch
  IF EXISTS (
    SELECT 1
    FROM movements
    WHERE status = 'in_progress'
      AND truck_id = p_truck_id
  ) THEN
    RAISE EXCEPTION 'Truck is already assigned to an active dispatch';
  END IF;

  IF v_truck_status = 'maintenance' THEN
    RAISE EXCEPTION 'Truck is in maintenance';
  END IF;

  IF p_tracking_mode = 'live' THEN
    IF v_truck_gps_loc IS NULL OR NOT EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'plant'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_gps_loc))
    ) THEN
      RAISE EXCEPTION 'Truck GPS must be at a geofence classified as a plant for live tracking (Current GPS location: %)', v_truck_gps_loc;
    END IF;

    v_truck_loc := v_truck_gps_loc;
  END IF;

  IF v_skid_status = 'maintenance' THEN
    RAISE EXCEPTION 'Skid is in maintenance';
  END IF;

  IF v_skid_status = 'in_transit' THEN
    RAISE EXCEPTION 'Skid is already in transit';
  END IF;

  IF v_skid_state != 'loaded' THEN
    RAISE EXCEPTION 'Skid must be loaded before dispatch (Current state: %)', v_skid_state;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'plant'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_skid_loc))
  ) THEN
    RAISE EXCEPTION 'Skid must be at a geofence classified as a plant (Current location: %)', v_skid_loc;
  END IF;

  -- 4. Fetch and validate the customer geofence for the outbound destination
  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'customer'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Customer geofence must be classified as a customer geofence';
  END IF;

  UPDATE trucks
  SET current_loc = CASE
        WHEN p_tracking_mode = 'live' THEN v_truck_loc
        ELSE current_loc
      END,
      current_loc_source = CASE
        WHEN p_tracking_mode = 'live' THEN 'gps'::truck_location_source
        ELSE 'manual'::truck_location_source
      END,
      gps_location_lat = CASE
        WHEN p_tracking_mode = 'manual' THEN lat
        ELSE gps_location_lat
      END,
      gps_location_lon = CASE
        WHEN p_tracking_mode = 'manual' THEN lon
        ELSE gps_location_lon
      END
  WHERE id = p_truck_id;

  -- 5. Create the parent movement record
  INSERT INTO movements (
    type,
    status,
    tracking_mode,
    truck_id,
    customer_id,
    skid_id_out,
    note
  ) VALUES (
    'dispatch',
    'in_progress',
    p_tracking_mode,
    p_truck_id,
    p_customer_id,
    p_skid_id_out,
    NULLIF(p_note, '')
  )
  RETURNING id INTO v_movement_id;

  -- 6. Automatically create the 'outbound' trip leg
  INSERT INTO trips (
    movement_id,
    status,
    direction,
    origin,
    destination,
    skid_origin,
    arrived
  ) VALUES (
    v_movement_id,
    'in_transit',
    'outbound',
    v_truck_loc,
    COALESCE(v_customer_geofence, 'CUSTOMER SITE'),
    v_skid_loc,
    FALSE
  );

  -- 7. Update truck and outgoing skid statuses to 'in_transit'
  UPDATE trucks
  SET status = 'in_transit'
  WHERE id = p_truck_id;

  IF p_tracking_mode = 'live' THEN
    UPDATE skids
    SET status = 'in_transit',
        current_loc = v_truck_loc
    WHERE id = p_skid_id_out;
  ELSE
    UPDATE skids
    SET status = 'in_transit'
    WHERE id = p_skid_id_out;
  END IF;

  RETURN v_movement_id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION create_pickup(
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_in UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_force_override BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_customer_id UUID;
  v_truck_status truck_status;
  v_truck_location_source truck_location_source;
  v_tracking_mode tracking_mode;
  v_truck_loc VARCHAR;
  v_customer_geofence VARCHAR;
  v_skid_status skid_status;
  v_skid_loc VARCHAR;
  v_final_note TEXT;
  v_movement_id UUID;
BEGIN
  -- 1. Lock and validate the truck
  SELECT status, current_loc, current_loc_source
  INTO v_truck_status, v_truck_loc, v_truck_location_source
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  IF v_truck_status = 'maintenance' THEN
    RAISE EXCEPTION 'Truck is in maintenance';
  END IF;

  IF v_truck_loc IS NULL OR TRIM(v_truck_loc) = ''
    OR UPPER(TRIM(v_truck_loc)) = 'PENDING'
  THEN
    RAISE EXCEPTION 'Truck does not have a known location for its return trip';
  END IF;

  v_tracking_mode := CASE
    WHEN v_truck_location_source = 'manual' THEN 'manual'::tracking_mode
    ELSE 'live'::tracking_mode
  END;

  IF EXISTS (
    SELECT 1
    FROM movements
    WHERE truck_id = p_truck_id
      AND status = 'in_progress'
  ) THEN
    RAISE EXCEPTION 'Truck already has an active movement';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'plant'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
  ) THEN
    RAISE EXCEPTION 'Truck is already at a plant';
  END IF;

  -- Associate the return with its customer when the truck is at one.
  IF p_customer_id IS NULL THEN
    SELECT id, geofence_name
    INTO v_customer_id, v_customer_geofence
    FROM customers
    WHERE UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    LIMIT 1;
  ELSE
    SELECT id, geofence_name
    INTO v_customer_id, v_customer_geofence
    FROM customers
    WHERE id = p_customer_id;

    IF NOT FOUND OR v_customer_geofence IS NULL THEN
      RAISE EXCEPTION 'Customer not found or has no geofence';
    END IF;

    IF NOT p_force_override
      AND UPPER(TRIM(v_truck_loc)) IS DISTINCT FROM UPPER(TRIM(v_customer_geofence))
    THEN
      RAISE EXCEPTION 'Truck location (%) does not match customer site (%)', v_truck_loc, v_customer_geofence;
    END IF;
  END IF;

  -- 3. Validate skid_id_in if already known at pickup time
  IF p_skid_id_in IS NOT NULL THEN
    SELECT status, current_loc
    INTO v_skid_status, v_skid_loc
    FROM skids
    WHERE id = p_skid_id_in
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pickup skid not found';
    END IF;

    IF v_skid_status != 'at_customer' THEN
      RAISE EXCEPTION 'Skid must be at a customer site for pickup (Current status: %)', v_skid_status;
    END IF;

    IF NOT p_force_override
      AND UPPER(TRIM(v_skid_loc)) IS DISTINCT FROM UPPER(TRIM(v_truck_loc))
    THEN
      RAISE EXCEPTION 'Skid is recorded at %, not at the truck location (%)', v_skid_loc, v_truck_loc;
    END IF;
  END IF;

  -- 4. Tag note if sensor override was used
  v_final_note := p_note;
  IF p_force_override
    AND v_customer_id IS NOT NULL
    AND UPPER(TRIM(v_truck_loc)) IS DISTINCT FROM UPPER(TRIM(v_customer_geofence))
  THEN
    v_final_note := TRIM(COALESCE(p_note, '') || ' [Manual Pickup Sensor Override]');
  END IF;

  -- 5. Create the 'pickup' movement
  INSERT INTO movements (
    type,
    status,
    tracking_mode,
    truck_id,
    customer_id,
    skid_id_in,
    note
  ) VALUES (
    'pickup',
    'in_progress',
    v_tracking_mode,
    p_truck_id,
    v_customer_id,
    p_skid_id_in,
    NULLIF(v_final_note, '')
  )
  RETURNING id INTO v_movement_id;

  -- 6. Create the 'inbound' trip leg directly
  INSERT INTO trips (
    movement_id,
    status,
    direction,
    origin,
    destination,
    skid_origin,
    arrived
  ) VALUES (
    v_movement_id,
    'in_transit',
    'inbound',
    v_truck_loc,
    'GASTECH PLANT',
    v_skid_loc,
    FALSE
  );

  -- 7. Mark truck (and skid, if provided) as 'in_transit'
  UPDATE trucks
  SET status = 'in_transit'
  WHERE id = p_truck_id;

  IF p_skid_id_in IS NOT NULL THEN
    UPDATE skids
    SET status = 'in_transit',
        current_loc = v_truck_loc
    WHERE id = p_skid_id_in;
  END IF;

  RETURN v_movement_id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION create_service_or_others(
  p_type movement_type,
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_out UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_tracking_mode tracking_mode DEFAULT 'live'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_status truck_status;
  v_skid_status skid_status;
  v_customer_geofence VARCHAR;
  v_movement_id UUID;
BEGIN
  IF p_type NOT IN ('service', 'others') THEN
    RAISE EXCEPTION 'Movement type must be service or others';
  END IF;

  IF p_note IS NULL OR TRIM(p_note) = '' THEN
    RAISE EXCEPTION 'Note is required for service movements';
  END IF;

  SELECT status
  INTO v_truck_status
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  IF v_truck_status != 'maintenance' THEN
    RAISE EXCEPTION 'Truck must be in maintenance for service movements';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM movements
    WHERE status = 'in_progress'
      AND truck_id = p_truck_id
  ) THEN
    RAISE EXCEPTION 'Truck is already assigned to an active movement';
  END IF;

  IF p_skid_id_out IS NOT NULL THEN
    SELECT status
    INTO v_skid_status
    FROM skids
    WHERE id = p_skid_id_out
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Skid not found';
    END IF;

    IF v_skid_status != 'maintenance' THEN
      RAISE EXCEPTION 'Skid must be in maintenance for service movements';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM movements
      WHERE status = 'in_progress'
        AND (skid_id_out = p_skid_id_out OR skid_id_in = p_skid_id_out)
    ) THEN
      RAISE EXCEPTION 'Skid is already assigned to an active movement';
    END IF;
  END IF;

  SELECT geofence_name
  INTO v_customer_geofence
  FROM customers
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'service'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Customer geofence must be classified as a service geofence';
  END IF;

  INSERT INTO movements (
    type,
    status,
    tracking_mode,
    truck_id,
    customer_id,
    skid_id_out,
    note
  ) VALUES (
    p_type,
    'in_progress',
    p_tracking_mode,
    p_truck_id,
    p_customer_id,
    p_skid_id_out,
    TRIM(p_note)
  )
  RETURNING id INTO v_movement_id;

  RETURN v_movement_id;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION dispatch_customer_skid_loading(p_loading_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_loading customer_skid_loadings%ROWTYPE;
BEGIN
  SELECT * INTO v_loading
  FROM customer_skid_loadings
  WHERE id = p_loading_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer skid loading not found'
      USING ERRCODE = 'P1001';
  END IF;

  IF v_loading.dispatched_at IS NOT NULL THEN
    RAISE EXCEPTION 'Customer skid loading has already been dispatched'
      USING ERRCODE = 'P1002';
  END IF;

  IF v_loading.state <> 'loaded' THEN
    RAISE EXCEPTION 'Customer skid must be loaded before it can be dispatched'
      USING ERRCODE = 'P1003';
  END IF;

  UPDATE customer_skid_loadings
  SET dispatched_at = NOW()
  WHERE id = p_loading_id;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS manual_dispatch_action(UUID, TEXT, UUID, TEXT);
DROP FUNCTION IF EXISTS manual_dispatch_action(UUID, TEXT);

CREATE OR REPLACE FUNCTION manual_dispatch_action(
  p_movement_id UUID,
  p_action TEXT
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_customer_geofence VARCHAR;
  v_truck_loc VARCHAR;
  v_trip_status trip_status;
  v_skid_origin VARCHAR;
  v_inbound_trip_id UUID;
BEGIN
  SELECT * INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.type != 'dispatch' OR v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Manual actions require an in-progress dispatch';
  END IF;

  IF v_movement.tracking_mode != 'manual' THEN
    RAISE EXCEPTION 'Manual actions are only available for manual dispatches';
  END IF;

  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = v_movement.customer_id;

  IF NOT FOUND OR v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'customer'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Dispatch customer must have a geofence classified as a customer';
  END IF;

  IF p_action = 'arrived_customer' THEN
    SELECT status INTO v_trip_status
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'outbound'
    FOR UPDATE;

    IF NOT FOUND OR v_trip_status != 'in_transit' THEN
      RAISE EXCEPTION 'Outbound trip is not in transit';
    END IF;

    UPDATE trips
    SET status = 'arrived',
        arrived = TRUE,
        arrived_at = COALESCE(arrived_at, NOW())
    WHERE movement_id = p_movement_id
      AND direction = 'outbound';

    PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

    UPDATE trucks
    SET current_loc = v_customer_geofence,
        current_loc_source = 'manual',
        gps_location_lat = lat,
        gps_location_lon = lon,
        status = 'at_customer'
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

    UPDATE skids
    SET current_loc = v_customer_geofence,
        status = 'at_customer'
    WHERE id = v_movement.skid_id_out;

    RETURN NULL;
  ELSIF p_action = 'returning' THEN
    SELECT current_loc
    INTO v_truck_loc
    FROM trucks
    WHERE id = v_movement.truck_id
    FOR UPDATE;

    SELECT status INTO v_trip_status
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'outbound'
    FOR UPDATE;

    IF NOT FOUND OR v_trip_status != 'arrived' THEN
      RAISE EXCEPTION 'Truck must arrive at the customer before starting the return trip';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
    ) THEN
      RAISE EXCEPTION 'An inbound trip is already active or has arrived';
    END IF;

    SELECT current_loc
    INTO v_skid_origin
    FROM skids
    WHERE id = v_movement.skid_id_out
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Dispatch skid not found';
    END IF;

    INSERT INTO trips (
      movement_id,
      status,
      direction,
      origin,
      destination,
      skid_origin,
      arrived
    ) VALUES (
      p_movement_id,
      'in_transit',
      'inbound',
      v_truck_loc,
      'GASTECH PLANT',
      v_skid_origin,
      FALSE
    )
    RETURNING id INTO v_inbound_trip_id;

    UPDATE trucks
    SET status = 'in_transit'
    WHERE id = v_movement.truck_id;

    RETURN v_inbound_trip_id;
  ELSE
    RAISE EXCEPTION 'Unsupported manual dispatch action: %', p_action;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION restart_trip(
  p_cancelled_trip_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement_id UUID;
  v_movement movements%ROWTYPE;
  v_cancelled_trip trips%ROWTYPE;
  v_truck_loc VARCHAR;
  v_truck_status truck_status;
  v_skid_id UUID;
  v_skid_loc VARCHAR;
  v_skid_status skid_status;
  v_restarted_trip_id UUID;
BEGIN
  SELECT movement_id
  INTO v_movement_id
  FROM trips
  WHERE id = p_cancelled_trip_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;

  SELECT *
  INTO v_movement
  FROM movements
  WHERE id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Only an in-progress movement can restart a trip';
  END IF;

  SELECT *
  INTO v_cancelled_trip
  FROM trips
  WHERE id = p_cancelled_trip_id
    AND movement_id = v_movement_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF v_cancelled_trip.status != 'cancelled' THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF v_cancelled_trip.direction != 'inbound' THEN
    RAISE EXCEPTION 'Only a cancelled inbound trip can be restarted';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM trips
    WHERE movement_id = v_movement_id
      AND direction = v_cancelled_trip.direction
      AND status != 'cancelled'
  ) THEN
    RAISE EXCEPTION 'An inbound trip is already active or has arrived';
  END IF;

  SELECT current_loc, status
  INTO v_truck_loc, v_truck_status
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  IF v_truck_status = 'maintenance' THEN
    RAISE EXCEPTION 'Truck is in maintenance';
  END IF;

  SELECT *
  INTO v_cancelled_trip
  FROM trips
  WHERE id = p_cancelled_trip_id
    AND movement_id = v_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF v_cancelled_trip.status != 'cancelled' THEN
    RAISE EXCEPTION 'Only a cancelled trip can be restarted';
  END IF;

  IF UPPER(TRIM(v_truck_loc)) != UPPER(TRIM(v_cancelled_trip.origin)) THEN
    RAISE EXCEPTION 'Truck location no longer matches the cancelled trip origin';
  END IF;

  v_skid_id := COALESCE(v_movement.skid_id_out, v_movement.skid_id_in);

  IF v_skid_id IS NOT NULL THEN
    SELECT current_loc, status
    INTO v_skid_loc, v_skid_status
    FROM skids
    WHERE id = v_skid_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Movement skid not found';
    END IF;

    IF v_skid_status = 'maintenance' THEN
      RAISE EXCEPTION 'Skid is in maintenance';
    END IF;
  END IF;

  UPDATE trips
  SET status = 'in_transit',
      skid_origin = v_skid_loc,
      arrived = FALSE,
      arrived_at = NULL,
      gps_arrived_at = NULL
  WHERE id = p_cancelled_trip_id
    AND movement_id = v_movement_id
  RETURNING id INTO v_restarted_trip_id;

  UPDATE trucks
  SET status = 'in_transit'
  WHERE id = v_movement.truck_id;

  IF v_skid_id IS NOT NULL AND v_movement.type = 'pickup' THEN
    UPDATE skids
    SET status = 'in_transit'
    WHERE id = v_skid_id;
  END IF;

  RETURN v_restarted_trip_id;
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS switch_dispatch_tracking_mode(UUID, tracking_mode);

CREATE OR REPLACE FUNCTION switch_dispatch_tracking_mode(
  p_movement_id UUID,
  p_tracking_mode tracking_mode
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_truck_loc VARCHAR;
  v_location_updated_at TIMESTAMPTZ;
  v_customer_geofence VARCHAR;
  v_outbound_status trip_status;
  v_outbound_gps_arrived_at TIMESTAMPTZ;
  v_inbound_status trip_status;
  v_inbound_gps_arrived_at TIMESTAMPTZ;
  v_at_customer BOOLEAN;
  v_at_plant BOOLEAN;
  v_skid_origin VARCHAR;
BEGIN
  SELECT * INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.type NOT IN ('dispatch', 'pickup')
    OR v_movement.status != 'in_progress'
  THEN
    RAISE EXCEPTION 'Tracking mode can only be changed on an in-progress dispatch or return trip';
  END IF;

  IF v_movement.tracking_mode = p_tracking_mode THEN
    RETURN;
  END IF;

  SELECT gps_current_loc, location_updated_at
  INTO v_truck_loc, v_location_updated_at
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  IF p_tracking_mode = 'live' THEN
    IF v_location_updated_at IS NULL
      OR v_location_updated_at < NOW() - INTERVAL '5 minutes'
    THEN
      RAISE EXCEPTION 'Latest GPS location is older than 5 minutes. Wait for a location sync before switching to live tracking';
    END IF;

    IF v_truck_loc IS NULL OR TRIM(v_truck_loc) = ''
      OR UPPER(TRIM(v_truck_loc)) = 'PENDING'
    THEN
      RAISE EXCEPTION 'A current GPS location is not available. Wait for a location sync before switching to live tracking';
    END IF;

    IF v_movement.type = 'pickup' THEN
      SELECT status, gps_arrived_at
      INTO v_inbound_status, v_inbound_gps_arrived_at
      FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled'
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Return trip not found';
      END IF;

      v_at_plant := UPPER(TRIM(v_truck_loc)) = 'GASTECH PLANT';
      v_inbound_gps_arrived_at := CASE
        WHEN v_at_plant THEN COALESCE(
          v_inbound_gps_arrived_at,
          v_location_updated_at,
          NOW()
        )
        ELSE NULL
      END;

      PERFORM set_config(
        'app.dispatch_tracking_mode_reconcile_location_update',
        'true',
        TRUE
      );

      UPDATE movements
      SET tracking_mode = 'live'
      WHERE id = p_movement_id;

      UPDATE trucks
      SET current_loc = v_truck_loc,
          current_loc_source = 'gps'
      WHERE id = v_movement.truck_id;

      PERFORM set_config(
        'app.dispatch_tracking_mode_reconcile_location_update',
        'false',
        TRUE
      );

      IF v_at_plant THEN
        UPDATE trips
        SET status = 'arrived',
            arrived = TRUE,
            arrived_at = COALESCE(v_inbound_gps_arrived_at, arrived_at),
            gps_arrived_at = v_inbound_gps_arrived_at
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status != 'cancelled';
      ELSE
        UPDATE trips
        SET status = 'in_transit',
            arrived = FALSE,
            arrived_at = NULL,
            gps_arrived_at = NULL
        WHERE movement_id = p_movement_id
          AND direction = 'inbound'
          AND status != 'cancelled';
      END IF;

      UPDATE trucks
      SET status = 'in_transit'
      WHERE id = v_movement.truck_id;

      UPDATE skids
      SET current_loc = v_truck_loc,
          status = 'in_transit'
      WHERE id = COALESCE(v_movement.skid_id_out, v_movement.skid_id_in)
        AND status = 'in_transit';

      RETURN;
    END IF;

    SELECT geofence_name INTO v_customer_geofence
    FROM customers
    WHERE id = v_movement.customer_id;

    IF NOT FOUND OR v_customer_geofence IS NULL THEN
      RAISE EXCEPTION 'Dispatch customer geofence is not available';
    END IF;

    SELECT status, gps_arrived_at
    INTO v_outbound_status, v_outbound_gps_arrived_at
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'outbound'
      AND status != 'cancelled'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Outbound trip not found';
    END IF;

    SELECT status, gps_arrived_at
    INTO v_inbound_status, v_inbound_gps_arrived_at
    FROM trips
    WHERE movement_id = p_movement_id
      AND direction = 'inbound'
      AND status != 'cancelled'
    FOR UPDATE;

    v_at_customer :=
      UPPER(TRIM(v_truck_loc)) = UPPER(TRIM(v_customer_geofence));
    v_at_plant := UPPER(TRIM(v_truck_loc)) = 'GASTECH PLANT';

    IF v_at_customer THEN
      v_outbound_gps_arrived_at := COALESCE(
        v_outbound_gps_arrived_at,
        v_location_updated_at,
        NOW()
      );
      UPDATE trips
      SET gps_arrived_at = v_outbound_gps_arrived_at
      WHERE movement_id = p_movement_id
        AND direction = 'outbound'
        AND status != 'cancelled';
    END IF;

    IF v_at_plant AND v_inbound_status IS NOT NULL THEN
      v_inbound_gps_arrived_at := COALESCE(
        v_inbound_gps_arrived_at,
        v_location_updated_at,
        NOW()
      );
      UPDATE trips
      SET gps_arrived_at = v_inbound_gps_arrived_at
      WHERE movement_id = p_movement_id
        AND direction = 'inbound'
        AND status != 'cancelled';
    END IF;

    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'true',
      TRUE
    );

    UPDATE movements
    SET tracking_mode = 'live'
    WHERE id = p_movement_id;

    UPDATE trucks
    SET current_loc = v_truck_loc,
        current_loc_source = 'gps'
    WHERE id = v_movement.truck_id;

    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'false',
      TRUE
    );

    IF v_outbound_gps_arrived_at IS NULL THEN
      UPDATE trips
      SET status = 'in_transit',
          arrived = FALSE,
          arrived_at = NULL
      WHERE movement_id = p_movement_id
        AND direction = 'outbound'
        AND status != 'cancelled';

      DELETE FROM trips
      WHERE movement_id = p_movement_id
        AND direction = 'inbound';

      UPDATE trucks
      SET status = CASE
        WHEN v_at_customer THEN 'at_customer'::truck_status
        ELSE 'in_transit'::truck_status
      END
      WHERE id = v_movement.truck_id;

      IF v_outbound_status = 'arrived' THEN
        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      ELSE
        UPDATE skids
        SET current_loc = v_truck_loc,
            status = CASE
              WHEN v_at_customer THEN 'at_customer'::skid_status
              ELSE 'in_transit'::skid_status
            END
        WHERE id = v_movement.skid_id_out
          AND status = 'in_transit';
      END IF;
    ELSE
      UPDATE trips
      SET status = 'arrived',
          arrived = TRUE,
          arrived_at = COALESCE(v_outbound_gps_arrived_at, arrived_at)
      WHERE movement_id = p_movement_id
        AND direction = 'outbound'
        AND status != 'cancelled';

      IF v_inbound_status IS NOT NULL THEN
        IF v_inbound_gps_arrived_at IS NOT NULL THEN
          UPDATE trips
          SET status = 'arrived',
              arrived = TRUE,
              arrived_at = COALESCE(v_inbound_gps_arrived_at, arrived_at)
          WHERE movement_id = p_movement_id
            AND direction = 'inbound'
            AND status != 'cancelled';
        ELSE
          UPDATE trips
          SET status = 'in_transit',
              arrived = FALSE,
              arrived_at = NULL
          WHERE movement_id = p_movement_id
            AND direction = 'inbound'
            AND status != 'cancelled';
        END IF;

        UPDATE trucks
        SET status = 'in_transit'
        WHERE id = v_movement.truck_id;

        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      ELSIF v_at_customer THEN
        UPDATE trucks
        SET status = 'at_customer'
        WHERE id = v_movement.truck_id;

        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      ELSE
        SELECT current_loc
        INTO v_skid_origin
        FROM skids
        WHERE id = v_movement.skid_id_out
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Dispatch skid not found';
        END IF;

        INSERT INTO trips (
          movement_id,
          status,
          direction,
          origin,
          destination,
          skid_origin,
          arrived,
          arrived_at,
          gps_arrived_at
        ) VALUES (
          p_movement_id,
          CASE
            WHEN v_at_plant THEN 'arrived'::trip_status
            ELSE 'in_transit'::trip_status
          END,
          'inbound',
          v_customer_geofence,
          'GASTECH PLANT',
          v_skid_origin,
          v_at_plant,
          CASE WHEN v_at_plant THEN v_location_updated_at END,
          CASE WHEN v_at_plant THEN v_location_updated_at END
        )
        ON CONFLICT (movement_id, direction)
          WHERE status != 'cancelled'
          DO NOTHING;

        UPDATE trucks
        SET status = 'in_transit'
        WHERE id = v_movement.truck_id;

        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer'
        WHERE id = v_movement.skid_id_out;
      END IF;
    END IF;
  ELSE
    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'true',
      TRUE
    );

    UPDATE movements
    SET tracking_mode = p_tracking_mode
    WHERE id = p_movement_id;

    UPDATE trucks
    SET current_loc_source = 'manual',
        gps_location_lat = lat,
        gps_location_lon = lon
    WHERE id = v_movement.truck_id;

    PERFORM set_config(
      'app.dispatch_tracking_mode_reconcile_location_update',
      'false',
      TRUE
    );
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION handle_truck_location_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement_id UUID;
  v_movement_type movement_type;
  v_tracking_mode tracking_mode;
  v_active_skid_id UUID;
  v_skid_origin VARCHAR;
  v_customer_geofence VARCHAR;
BEGIN
  IF current_setting(
    'app.dispatch_tracking_mode_reconcile_location_update',
    TRUE
  ) = 'true' THEN
    RETURN NEW;
  END IF;

  IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
    AND current_setting('app.trip_cancellation_location_update', TRUE) = 'true'
  THEN
    RETURN NEW;
  END IF;

  IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
    OR NEW.gps_current_loc IS DISTINCT FROM OLD.gps_current_loc
    OR NEW.current_loc_source IS DISTINCT FROM OLD.current_loc_source
  THEN
    SELECT m.id, m.type, m.tracking_mode, COALESCE(m.skid_id_out, m.skid_id_in), c.geofence_name
    INTO v_movement_id, v_movement_type, v_tracking_mode, v_active_skid_id, v_customer_geofence
    FROM movements m
    LEFT JOIN customers c ON c.id = m.customer_id
    WHERE m.truck_id = NEW.id
      AND m.type IN ('dispatch', 'pickup')
      AND m.status = 'in_progress'
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN NEW;
    END IF;

    -- Retain arrival evidence even while manual tracking controls the displayed location.
    IF NEW.gps_current_loc IS NOT NULL THEN
      UPDATE trips
      SET gps_arrived_at = COALESCE(
        gps_arrived_at,
        NEW.location_updated_at,
        NOW()
      )
      WHERE movement_id = v_movement_id
        AND status != 'cancelled'
        AND UPPER(TRIM(destination)) = UPPER(TRIM(NEW.gps_current_loc));
    END IF;

    IF v_tracking_mode = 'manual' THEN
      IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
        AND current_setting('app.manual_dispatch_location_update', TRUE) IS DISTINCT FROM 'true'
      THEN
        NEW.current_loc := OLD.current_loc;
      END IF;
      IF NEW.current_loc_source IS DISTINCT FROM OLD.current_loc_source
        AND current_setting('app.manual_dispatch_location_update', TRUE) IS DISTINCT FROM 'true'
        AND current_setting('app.trip_cancellation_location_update', TRUE) IS DISTINCT FROM 'true'
      THEN
        NEW.current_loc_source := OLD.current_loc_source;
      END IF;
      RETURN NEW;
    END IF;

    IF TRIM(NEW.current_loc) IS NOT DISTINCT FROM TRIM(OLD.current_loc) THEN
      RETURN NEW;
    END IF;

    IF NEW.status IN ('in_transit', 'at_customer') THEN
      -- Outbound arrival & inbound creation only apply to full roundtrip dispatches
      IF v_movement_type = 'dispatch' THEN
        IF TRIM(NEW.current_loc) = TRIM(v_customer_geofence) THEN
          NEW.status := 'at_customer';

          UPDATE trips
          SET status = 'arrived',
              arrived = TRUE,
              arrived_at = COALESCE(arrived_at, NOW())
          WHERE movement_id = v_movement_id
            AND direction = 'outbound'
            AND status = 'in_transit';

        ELSIF OLD.status = 'at_customer' AND TRIM(NEW.current_loc) != TRIM(v_customer_geofence) THEN
          NEW.status := 'in_transit';

          IF v_active_skid_id IS NOT NULL THEN
            SELECT current_loc
            INTO v_skid_origin
            FROM skids
            WHERE id = v_active_skid_id
            FOR UPDATE;
          END IF;

          INSERT INTO trips (
            movement_id,
            status,
            direction,
            origin,
            destination,
            skid_origin,
            arrived
          ) VALUES (
            v_movement_id,
            'in_transit',
            'inbound',
            OLD.current_loc,
            'GASTECH PLANT',
            v_skid_origin,
            FALSE
          )
          ON CONFLICT (movement_id, direction)
            WHERE status != 'cancelled'
            DO NOTHING;
        END IF;
      END IF;

      -- Inbound arrival at GASTECH PLANT applies to BOTH 'dispatch' and 'pickup'
      IF TRIM(NEW.current_loc) = 'GASTECH PLANT' THEN
        UPDATE trips
        SET status = 'arrived',
            arrived = TRUE,
            arrived_at = COALESCE(arrived_at, NOW())
        WHERE movement_id = v_movement_id
          AND direction = 'inbound'
          AND status = 'in_transit';
      END IF;

      -- Record an outbound dispatch arrival on both the truck and its skid.
      IF v_active_skid_id IS NOT NULL THEN
        IF v_movement_type = 'dispatch' THEN
          IF TRIM(NEW.current_loc) = TRIM(v_customer_geofence) THEN
            UPDATE skids
            SET current_loc = v_customer_geofence,
                status = 'at_customer'
            WHERE id = v_active_skid_id
              AND status = 'in_transit';
          ELSIF EXISTS (
            SELECT 1
            FROM trips
            WHERE movement_id = v_movement_id
              AND direction = 'outbound'
              AND status = 'in_transit'
          ) THEN
            UPDATE skids
            SET current_loc = NEW.current_loc
            WHERE id = v_active_skid_id
              AND status = 'in_transit';
          END IF;
        ELSE
          UPDATE skids
          SET current_loc = NEW.current_loc
          WHERE id = v_active_skid_id
            AND status = 'in_transit';
        END IF;
      END IF;
    END IF;

  END IF;

  RETURN NEW;
END;
$$;


-- Attach the trigger to the trucks table
DROP TRIGGER IF EXISTS trg_truck_location_update ON trucks;

CREATE TRIGGER trg_truck_location_update
BEFORE UPDATE OF current_loc, current_loc_source, gps_current_loc ON trucks
FOR EACH ROW
EXECUTE FUNCTION handle_truck_location_update();
