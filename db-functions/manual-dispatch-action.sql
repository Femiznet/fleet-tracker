CREATE OR REPLACE FUNCTION _validate_and_lock_manual_dispatch(
  p_movement_id UUID
)
RETURNS movements
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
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

  RETURN v_movement;
END;
$$;

CREATE OR REPLACE FUNCTION _handle_manual_dispatch_arrival(
  p_movement movements,
  p_customer_geofence VARCHAR
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_trip_status trip_status;
BEGIN
  -- 1. Lock & validate outbound trip
  SELECT status INTO v_trip_status
  FROM trips
  WHERE movement_id = p_movement.id
    AND direction = 'outbound'
  FOR UPDATE;

  IF NOT FOUND OR v_trip_status != 'in_transit' THEN
    RAISE EXCEPTION 'Outbound trip is not in transit';
  END IF;

  -- 2. Lock truck & skid rows before updating to prevent GPS race conditions
  PERFORM 1 FROM trucks WHERE id = p_movement.truck_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispatch truck not found';
  END IF;

  PERFORM 1 FROM skids WHERE id = p_movement.skid_id_out FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispatch skid not found';
  END IF;

  -- 3. Mark outbound trip arrived
  UPDATE trips
  SET status = 'arrived',
      arrived = TRUE,
      arrived_at = COALESCE(arrived_at, NOW())
  WHERE movement_id = p_movement.id
    AND direction = 'outbound';

  -- 4. Update truck location and status
  PERFORM set_config('app.manual_dispatch_location_update', 'true', TRUE);

  UPDATE trucks
  SET current_loc = p_customer_geofence,
      current_loc_source = 'manual',
      gps_location_lat = lat,
      gps_location_lon = lon,
      status = 'at_customer'
  WHERE id = p_movement.truck_id;

  PERFORM set_config('app.manual_dispatch_location_update', 'false', TRUE);

  -- 5. Update outgoing skid location and status
  UPDATE skids
  SET current_loc = p_customer_geofence,
      status = 'at_customer',
      location_verification_status = 'pending'
  WHERE id = p_movement.skid_id_out;
END;
$$;


CREATE OR REPLACE FUNCTION _handle_manual_dispatch_return(
  p_movement movements,
  p_customer_geofence VARCHAR
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_loc VARCHAR;
  v_trip_status trip_status;
  v_skid_origin VARCHAR;
  v_inbound_trip_id UUID;
BEGIN
  SELECT current_loc INTO v_truck_loc
  FROM trucks
  WHERE id = p_movement.truck_id
  FOR UPDATE;

  SELECT status INTO v_trip_status
  FROM trips
  WHERE movement_id = p_movement.id
    AND direction = 'outbound'
  FOR UPDATE;

  IF NOT FOUND OR v_trip_status != 'arrived' THEN
    RAISE EXCEPTION 'Truck must arrive at the customer before starting the return trip';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM trips
    WHERE movement_id = p_movement.id
      AND direction = 'inbound'
      AND status != 'cancelled'
  ) THEN
    RAISE EXCEPTION 'An inbound trip is already active or has arrived';
  END IF;

  SELECT CASE
    WHEN current_loc IS NULL OR UPPER(TRIM(current_loc)) = 'PENDING'
      THEN p_customer_geofence
    ELSE current_loc
  END
  INTO v_skid_origin
  FROM skids
  WHERE id = p_movement.skid_id_out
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
    p_movement.id,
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
  WHERE id = p_movement.truck_id;

  RETURN v_inbound_trip_id;
END;
$$;


DROP FUNCTION IF EXISTS mark_manual_dispatch_arrived(UUID);

CREATE OR REPLACE FUNCTION mark_manual_dispatch_arrived(
  p_movement_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_customer_geofence VARCHAR;
BEGIN
  v_movement          := _validate_and_lock_manual_dispatch(p_movement_id);
  v_customer_geofence := _validate_customer_geofence(v_movement.customer_id);

  PERFORM _handle_manual_dispatch_arrival(v_movement, v_customer_geofence);
END;
$$;

DROP FUNCTION IF EXISTS start_manual_dispatch_return(UUID);

CREATE OR REPLACE FUNCTION start_manual_dispatch_return(
  p_movement_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_customer_geofence VARCHAR;
BEGIN
  v_movement          := _validate_and_lock_manual_dispatch(p_movement_id);
  v_customer_geofence := _validate_customer_geofence(v_movement.customer_id);

  RETURN _handle_manual_dispatch_return(v_movement, v_customer_geofence);
END;
$$;
