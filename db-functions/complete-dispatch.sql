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
  v_skid_in_location_verification skid_location_verification_status;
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
    SELECT status, current_loc, location_verification_status
    INTO v_skid_in_status, v_skid_in_loc, v_skid_in_location_verification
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
        AND NOT (
          v_skid_in_location_verification = 'in_plant'
          AND UPPER(TRIM(v_skid_in_loc)) = 'GASTECH PLANT'
        )
        AND NOT (
          v_skid_in_location_verification = 'pending'
          AND v_skid_in_status != 'in_transit'
        )
      THEN
        RAISE EXCEPTION 'Returned skid must be at a customer site (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
      END IF;
    ELSE
      -- For a pickup, allow 'at_customer' OR 'in_transit' (only if already attached to this pickup)
      IF v_skid_in_status NOT IN ('at_customer', 'in_transit')
        AND NOT (
          v_skid_in_location_verification = 'pending'
          AND v_skid_in_status != 'in_transit'
        )
      THEN
        RAISE EXCEPTION 'Returned skid must be at a customer site or in transit on this pickup (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
      END IF;

      IF v_skid_in_status = 'in_transit' AND v_movement.skid_id_in IS DISTINCT FROM v_skid_in_id THEN
        RAISE EXCEPTION 'Returned skid is currently in transit on another movement';
      END IF;
    END IF;

    IF (v_movement.type = 'dispatch' OR v_skid_in_status = 'at_customer')
      AND UPPER(TRIM(v_skid_in_loc)) IS DISTINCT FROM UPPER(TRIM(v_inbound_origin))
      AND NOT (
        v_skid_in_location_verification = 'in_plant'
        AND UPPER(TRIM(v_skid_in_loc)) = 'GASTECH PLANT'
      )
      AND NOT (
        v_skid_in_location_verification = 'pending'
        AND v_skid_in_status != 'in_transit'
      )
    THEN
      RAISE EXCEPTION 'Returned skid is recorded at %, but the truck returned from %', v_skid_in_loc, v_inbound_origin;
    END IF;
  END IF;


  -- 6. Update Skid Locations & Statuses
  IF v_movement.type = 'dispatch' THEN
    IF v_skid_in_id IS NOT NULL AND v_skid_in_id = v_movement.skid_id_out THEN
      UPDATE skids
      SET status = CASE
            WHEN v_skid_in_location_verification = 'pending'
              AND v_skid_in_status = 'maintenance'
            THEN 'maintenance'::skid_status
            ELSE 'available'::skid_status
          END,
          current_loc = 'GASTECH PLANT',
          location_verification_status = 'in_plant'
      WHERE id = v_movement.skid_id_out;
    ELSE
      UPDATE skids
      SET status = 'at_customer',
          current_loc = COALESCE(v_customer_geofence, 'AT CUSTOMER'),
          location_verification_status = 'pending'
      WHERE id = v_movement.skid_id_out;

      IF v_skid_in_id IS NOT NULL THEN
        UPDATE skids
        SET status = CASE
              WHEN v_skid_in_location_verification = 'pending'
                AND v_skid_in_status = 'maintenance'
              THEN 'maintenance'::skid_status
              ELSE 'available'::skid_status
            END,
            current_loc = 'GASTECH PLANT',
            location_verification_status = 'in_plant'
        WHERE id = v_skid_in_id;
      END IF;
    END IF;
  ELSE
    -- Movement type is 'pickup': mark the picked-up skid available at GASTECH PLANT
    IF v_skid_in_id IS NOT NULL THEN
      UPDATE skids
      SET status = CASE
            WHEN v_skid_in_location_verification = 'pending'
              AND v_skid_in_status = 'maintenance'
            THEN 'maintenance'::skid_status
            ELSE 'available'::skid_status
          END,
          current_loc = 'GASTECH PLANT',
          location_verification_status = 'in_plant'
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
  SET status = 'available',
      operational_state = 'available'::truck_operational_state
  WHERE id = v_movement.truck_id;
END;
$$;

