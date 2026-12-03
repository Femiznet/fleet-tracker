DROP FUNCTION IF EXISTS create_pickup(UUID, UUID, UUID, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION create_pickup(
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_in UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_force_override BOOLEAN DEFAULT FALSE,
  p_returning_from_geofence_id UUID DEFAULT NULL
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
  v_return_origin TEXT;
  v_skid_status skid_status;
  v_skid_loc VARCHAR;
  v_skid_location_verification skid_location_verification_status;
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

  IF p_returning_from_geofence_id IS NOT NULL THEN
    SELECT TRIM(geofence_name)
    INTO v_return_origin
    FROM geofence_zones
    WHERE id = p_returning_from_geofence_id
      AND type != 'plant'
      AND geofence_name IS NOT NULL
      AND TRIM(geofence_name) != '';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Returning from must be a non-plant geofence';
    END IF;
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

  -- Associate the return with its customer when its origin is a customer site.
  IF p_customer_id IS NULL THEN
    SELECT id, geofence_name
    INTO v_customer_id, v_customer_geofence
    FROM customers
    WHERE UPPER(TRIM(geofence_name)) = UPPER(TRIM(COALESCE(v_return_origin, v_truck_loc)))
    LIMIT 1;
  ELSE
    SELECT id, geofence_name
    INTO v_customer_id, v_customer_geofence
    FROM customers
    WHERE id = p_customer_id;

    IF NOT FOUND OR v_customer_geofence IS NULL THEN
      RAISE EXCEPTION 'Customer not found or has no geofence';
    END IF;

    IF v_return_origin IS NOT NULL
      AND UPPER(TRIM(v_return_origin)) IS DISTINCT FROM UPPER(TRIM(v_customer_geofence))
    THEN
      RAISE EXCEPTION 'Selected return origin does not match the customer site';
    END IF;

    IF NOT p_force_override
      AND UPPER(TRIM(v_truck_loc)) IS DISTINCT FROM UPPER(TRIM(v_customer_geofence))
    THEN
      RAISE EXCEPTION 'Truck location (%) does not match customer site (%)', v_truck_loc, v_customer_geofence;
    END IF;
  END IF;

  -- 3. Validate skid_id_in if already known at pickup time
  IF p_skid_id_in IS NOT NULL THEN
    SELECT status, current_loc, location_verification_status
    INTO v_skid_status, v_skid_loc, v_skid_location_verification
    FROM skids
    WHERE id = p_skid_id_in
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pickup skid not found';
    END IF;

    IF v_skid_status != 'at_customer' THEN
      RAISE EXCEPTION 'Skid must be at a customer site for pickup (Current status: %)', v_skid_status;
    END IF;

    IF v_skid_location_verification = 'pending' THEN
      RAISE EXCEPTION 'Skid location must be confirmed before pickup';
    END IF;

    IF NOT p_force_override
      AND UPPER(TRIM(v_skid_loc)) IS DISTINCT FROM UPPER(TRIM(COALESCE(v_return_origin, v_truck_loc)))
    THEN
      RAISE EXCEPTION 'Skid is recorded at %, not at the return origin (%)', v_skid_loc, COALESCE(v_return_origin, v_truck_loc);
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
    COALESCE(v_return_origin, v_truck_loc),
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
        current_loc = COALESCE(v_return_origin, v_truck_loc),
        location_verification_status = 'pending'
    WHERE id = p_skid_id_in;
  END IF;

  RETURN v_movement_id;
END;
$$;
