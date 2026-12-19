CREATE OR REPLACE FUNCTION _validate_and_lock_movement_for_completion(
  p_movement_id UUID,
  p_skid_id_in UUID,
  p_note TEXT
)
RETURNS movements
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_skid_in_id UUID;
  v_final_note TEXT;
BEGIN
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

  -- Attach resolved values onto the in-memory record so downstream helpers can use them
  v_movement.skid_id_in := v_skid_in_id;
  v_movement.completion_note := v_final_note;

  RETURN v_movement;
END;
$$;

CREATE OR REPLACE FUNCTION _confirm_and_record_plant_arrival(
  p_movement movements
)
RETURNS VARCHAR
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_gps_loc VARCHAR;
  v_inbound_status trip_status;
  v_inbound_origin VARCHAR;
BEGIN
  SELECT gps_current_loc INTO v_truck_gps_loc
  FROM trucks
  WHERE id = p_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  IF p_movement.tracking_mode = 'manual' THEN
    IF NOT EXISTS (
      SELECT 1 FROM geofence_zones
      WHERE type = 'plant' AND UPPER(TRIM(geofence_name)) = 'GASTECH PLANT'
    ) THEN
      RAISE EXCEPTION 'GASTECH PLANT must be classified as a plant geofence';
    END IF;

    IF p_movement.type = 'dispatch' AND NOT EXISTS (
      SELECT 1 FROM trips
      WHERE movement_id = p_movement.id AND direction = 'outbound' AND status = 'arrived'
    ) THEN
      RAISE EXCEPTION 'Truck must arrive at the customer before completing the dispatch';
    END IF;

    SELECT status INTO v_inbound_status
    FROM trips
    WHERE movement_id = p_movement.id
      AND direction = 'inbound'
      AND status != 'cancelled'
    FOR UPDATE;

    IF NOT FOUND
      OR (p_movement.type = 'dispatch' AND v_inbound_status != 'in_transit')
      OR (p_movement.type = 'pickup' AND v_inbound_status NOT IN ('in_transit', 'arrived'))
    THEN
      RAISE EXCEPTION '%', CASE
        WHEN p_movement.type = 'dispatch' THEN 'Return trip is not in transit'
        ELSE 'Return trip is not active'
      END;
    END IF;

    PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

    UPDATE trucks
    SET current_loc = 'GASTECH PLANT',
        current_loc_source = 'manual',
        gps_location_lat = lat,
        gps_location_lon = lon
    WHERE id = p_movement.truck_id;

    PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

    UPDATE trips
    SET status = 'arrived',
        arrived = TRUE,
        arrived_at = COALESCE(arrived_at, NOW())
    WHERE movement_id = p_movement.id
      AND direction = 'inbound'
      AND status = 'in_transit';

  ELSE
    -- Live tracking mode
    IF NOT EXISTS (
      SELECT 1 FROM trips
      WHERE movement_id = p_movement.id AND direction = 'inbound' AND status = 'arrived'
    ) THEN
      RAISE EXCEPTION '%', CASE
        WHEN p_movement.type = 'dispatch' THEN 'Return trip has not arrived at GASTECH PLANT'
        ELSE 'Inbound return trip has not arrived at GASTECH PLANT'
      END;
    END IF;

    IF UPPER(TRIM(COALESCE(v_truck_gps_loc, ''))) != 'GASTECH PLANT' THEN
      RAISE EXCEPTION 'Truck GPS must confirm arrival at GASTECH PLANT to complete this movement (Current GPS location: %)', v_truck_gps_loc;
    END IF;

    UPDATE trucks
    SET current_loc = v_truck_gps_loc,
        current_loc_source = 'gps'
    WHERE id = p_movement.truck_id;
  END IF;

  SELECT origin INTO v_inbound_origin
  FROM trips
  WHERE movement_id = p_movement.id
    AND direction = 'inbound'
    AND status = 'arrived'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return trip has not arrived at GASTECH PLANT';
  END IF;

  RETURN v_inbound_origin;
END;
$$;

CREATE OR REPLACE FUNCTION _validate_and_lock_returned_skid(
  p_movement movements,
  p_orig_movement_skid_id_in UUID,
  p_inbound_origin VARCHAR
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_skid_in_status skid_status;
  v_skid_in_loc VARCHAR;
  v_skid_in_verification skid_location_verification_status;
BEGIN
  IF p_movement.skid_id_in IS NULL THEN
    RETURN;
  END IF;

  SELECT status, current_loc, location_verification_status
  INTO v_skid_in_status, v_skid_in_loc, v_skid_in_verification
  FROM skids
  WHERE id = p_movement.skid_id_in
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Returned skid not found';
  END IF;

  IF p_movement.type = 'dispatch' THEN
    IF v_skid_in_status != 'at_customer'
      AND NOT (v_skid_in_status = 'in_transit' AND p_movement.skid_id_in = p_movement.skid_id_out)
      AND NOT (v_skid_in_verification = 'in_plant' AND UPPER(TRIM(v_skid_in_loc)) = 'GASTECH PLANT')
      AND NOT (v_skid_in_verification = 'pending' AND v_skid_in_status != 'in_transit')
    THEN
      RAISE EXCEPTION 'Returned skid must be at a customer site (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
    END IF;
  ELSE
    IF v_skid_in_status NOT IN ('at_customer', 'in_transit')
      AND NOT (v_skid_in_verification = 'pending' AND v_skid_in_status != 'in_transit')
    THEN
      RAISE EXCEPTION 'Returned skid must be at a customer site or in transit on this pickup (Current status: %, Location: %)', v_skid_in_status, v_skid_in_loc;
    END IF;

    IF v_skid_in_status = 'in_transit' AND p_orig_movement_skid_id_in IS DISTINCT FROM p_movement.skid_id_in THEN
      RAISE EXCEPTION 'Returned skid is currently in transit on another movement';
    END IF;
  END IF;

  IF (p_movement.type = 'dispatch' OR v_skid_in_status = 'at_customer')
    AND UPPER(TRIM(v_skid_in_loc)) IS DISTINCT FROM UPPER(TRIM(p_inbound_origin))
    AND NOT (v_skid_in_verification = 'in_plant' AND UPPER(TRIM(v_skid_in_loc)) = 'GASTECH PLANT')
    AND NOT (v_skid_in_verification = 'pending' AND v_skid_in_status != 'in_transit')
  THEN
    RAISE EXCEPTION 'Returned skid is recorded at %, but the truck returned from %', v_skid_in_loc, p_inbound_origin;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION _apply_movement_completion_skid_updates(
  p_movement movements,
  p_customer_geofence VARCHAR,
  p_skid_in_state skid_state
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  -- 1. If dispatch left skid_id_out at the customer (i.e. it wasn't brought back), mark it at_customer
  IF p_movement.type = 'dispatch'
    AND (p_movement.skid_id_in IS NULL OR p_movement.skid_id_in != p_movement.skid_id_out)
  THEN
    UPDATE skids
    SET status = 'at_customer',
        current_loc = COALESCE(p_customer_geofence, 'AT CUSTOMER'),
        location_verification_status = 'pending'
    WHERE id = p_movement.skid_id_out;
  END IF;

  -- 2. Return skid_id_in (whether same skid or swapped skid) to GASTECH PLANT
  IF p_movement.skid_id_in IS NOT NULL THEN
    UPDATE skids
    SET status = CASE
          WHEN location_verification_status = 'pending' AND status = 'maintenance'
            THEN 'maintenance'::skid_status
          ELSE 'available'::skid_status
        END,
        current_loc = 'GASTECH PLANT',
        location_verification_status = 'in_plant',
        state = p_skid_in_state
    WHERE id = p_movement.skid_id_in;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION _finalize_movement_completion(
  p_movement movements,
  p_skid_in_state skid_state
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE trips
  SET status = 'arrived',
      arrived = TRUE,
      arrived_at = COALESCE(arrived_at, NOW())
  WHERE movement_id = p_movement.id
    AND status = 'in_transit';

  UPDATE movements
  SET status = 'completed',
      closed_at = NOW(),
      skid_id_in = p_movement.skid_id_in,
      skid_in_state = CASE WHEN p_movement.skid_id_in IS NOT NULL THEN p_skid_in_state ELSE NULL END,
      completion_note = p_movement.completion_note
  WHERE id = p_movement.id;

  UPDATE trucks
  SET status = 'available',
      operational_state = 'available'::truck_operational_state
  WHERE id = p_movement.truck_id;
END;
$$;

DROP FUNCTION IF EXISTS complete_dispatch(UUID, UUID, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS complete_dispatch(UUID, UUID, TEXT, skid_state);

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
  v_orig_skid_id_in UUID;
  v_inbound_origin VARCHAR;
  v_customer_geofence VARCHAR;
BEGIN
  -- Capture original skid_id_in before coalescing with p_skid_id_in
  SELECT skid_id_in INTO v_orig_skid_id_in
  FROM movements
  WHERE id = p_movement_id;

  -- 1. Validate & lock movement + check note/skid requirements
  v_movement := _validate_and_lock_movement_for_completion(
    p_movement_id,
    p_skid_id_in,
    p_note
  );

  -- 2. Confirm plant arrival & update truck/inbound trip
  v_inbound_origin := _confirm_and_record_plant_arrival(v_movement);

  -- 3. Fetch customer geofence (nullable for non-customer pickups)
  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = v_movement.customer_id;

  -- 4. Validate & lock returned skid (if provided)
  PERFORM _validate_and_lock_returned_skid(
    v_movement,
    v_orig_skid_id_in,
    v_inbound_origin
  );

  -- 5. Update skid statuses & locations
  PERFORM _apply_movement_completion_skid_updates(
    v_movement,
    v_customer_geofence,
    skid_in_state
  );

  -- 6. Close trips, complete movement, and free truck
  PERFORM _finalize_movement_completion(v_movement, skid_in_state);
END;
$$;
