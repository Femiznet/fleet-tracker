CREATE OR REPLACE FUNCTION _validate_and_lock_truck_for_dispatch(
  p_truck_id UUID,
  p_tracking_mode tracking_mode
)
RETURNS VARCHAR
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_status truck_status;
  v_truck_loc VARCHAR;
  v_truck_gps_loc VARCHAR;
BEGIN
  SELECT status, current_loc, gps_current_loc
  INTO v_truck_status, v_truck_loc, v_truck_gps_loc
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  IF EXISTS (
    SELECT 1 FROM movements
    WHERE status = 'in_progress' AND truck_id = p_truck_id
  ) THEN
    RAISE EXCEPTION 'Truck is already assigned to an active dispatch';
  END IF;

  IF v_truck_status = 'maintenance' THEN
    RAISE EXCEPTION 'Truck is in maintenance';
  END IF;

  IF p_tracking_mode = 'live' THEN
    IF v_truck_gps_loc IS NULL
      OR TRIM(v_truck_gps_loc) = ''
      OR UPPER(TRIM(v_truck_gps_loc)) = 'PENDING'
    THEN
      RAISE EXCEPTION 'Truck GPS location is not available for live tracking (Current GPS location: %)', v_truck_gps_loc;
    END IF;
    RETURN v_truck_gps_loc;
  END IF;

  RETURN v_truck_loc;
END;
$$;

CREATE OR REPLACE FUNCTION _validate_and_lock_skid_for_dispatch(
  p_skid_id UUID
)
RETURNS VARCHAR
LANGUAGE plpgsql
AS $$
DECLARE
  v_skid_status skid_status;
  v_skid_state skid_state;
  v_skid_loc VARCHAR;
  v_skid_customer_id UUID;
  v_skid_location_verification skid_location_verification_status;
BEGIN
  SELECT status, state, current_loc, customer_id, location_verification_status
  INTO v_skid_status, v_skid_state, v_skid_loc, v_skid_customer_id, v_skid_location_verification
  FROM skids
  WHERE id = p_skid_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Outgoing skid not found';
  END IF;

  IF EXISTS (
    SELECT 1 FROM movements
    WHERE type = 'dispatch' AND status = 'in_progress' AND skid_id_out = p_skid_id
  ) THEN
    RAISE EXCEPTION 'Skid is already assigned to an active dispatch';
  END IF;

  IF v_skid_customer_id IS NOT NULL THEN
    RAISE EXCEPTION 'Customer-owned skids are not eligible for company dispatch';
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
    SELECT 1 FROM geofence_zones
    WHERE type = 'plant'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_skid_loc))
  ) THEN
    RAISE EXCEPTION 'Skid must be at a geofence classified as a plant (Current location: %)', v_skid_loc;
  END IF;

  IF v_skid_location_verification = 'pending' THEN
    RAISE EXCEPTION 'Skid location must be confirmed in the plant before dispatch';
  END IF;

  RETURN v_skid_loc;
END;
$$;

CREATE OR REPLACE FUNCTION _validate_customer_geofence(
  p_customer_id UUID
)
RETURNS VARCHAR
LANGUAGE plpgsql
AS $$
DECLARE
  v_customer_geofence VARCHAR;
BEGIN
  SELECT geofence_name INTO v_customer_geofence
  FROM customers
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1 FROM geofence_zones
    WHERE type = 'customer'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Customer geofence must be classified as a customer geofence';
  END IF;

  RETURN v_customer_geofence;
END;
$$;

CREATE OR REPLACE FUNCTION _execute_dispatch_records(
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_out UUID,
  p_truck_loc VARCHAR,
  p_skid_origin VARCHAR,
  p_customer_geofence VARCHAR,
  p_note TEXT,
  p_tracking_mode tracking_mode
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement_id UUID;
BEGIN
  -- 1. Update truck location, coordinates, and status
  UPDATE trucks
  SET status = 'in_transit',
      current_loc = CASE WHEN p_tracking_mode = 'live' THEN p_truck_loc ELSE current_loc END,
      current_loc_source = CASE WHEN p_tracking_mode = 'live' THEN 'gps'::truck_location_source ELSE 'manual'::truck_location_source END,
      gps_location_lat = CASE WHEN p_tracking_mode = 'manual' THEN lat ELSE gps_location_lat END,
      gps_location_lon = CASE WHEN p_tracking_mode = 'manual' THEN lon ELSE gps_location_lon END
  WHERE id = p_truck_id;

  -- 2. Create parent movement record
  INSERT INTO movements (
    type, status, tracking_mode, truck_id, customer_id, skid_id_out, note
  ) VALUES (
    'dispatch', 'in_progress', p_tracking_mode, p_truck_id, p_customer_id, p_skid_id_out, NULLIF(p_note, '')
  )
  RETURNING id INTO v_movement_id;

  -- 3. Create outbound trip leg
  INSERT INTO trips (
    movement_id, status, direction, origin, destination, skid_origin, arrived
  ) VALUES (
    v_movement_id, 'in_transit', 'outbound', 'GASTECH PLANT', COALESCE(p_customer_geofence, 'CUSTOMER SITE'), p_skid_origin, FALSE
  );

  -- 4. Update outgoing skid status and location
  UPDATE skids
  SET status = 'in_transit',
      current_loc = CASE WHEN p_tracking_mode = 'live' THEN p_truck_loc ELSE current_loc END,
      location_verification_status = 'pending'
  WHERE id = p_skid_id_out;

  RETURN v_movement_id;
END;
$$;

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
  v_truck_loc VARCHAR;
  v_skid_loc VARCHAR;
  v_customer_geofence VARCHAR;
BEGIN
  -- 1. Validate & lock resources
  v_truck_loc         := _validate_and_lock_truck_for_dispatch(p_truck_id, p_tracking_mode);
  v_skid_loc          := _validate_and_lock_skid_for_dispatch(p_skid_id_out);
  v_customer_geofence := _validate_customer_geofence(p_customer_id);

  -- 2. Perform database writes and return new movement ID
  RETURN _execute_dispatch_records(
    p_truck_id,
    p_customer_id,
    p_skid_id_out,
    v_truck_loc,
    v_skid_loc,
    v_customer_geofence,
    p_note,
    p_tracking_mode
  );
END;
$$;
