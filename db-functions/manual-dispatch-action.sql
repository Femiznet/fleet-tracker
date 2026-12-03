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
        status = 'at_customer',
        location_verification_status = 'pending'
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

    SELECT CASE
      WHEN current_loc IS NULL OR UPPER(TRIM(current_loc)) = 'PENDING'
        THEN v_customer_geofence
      ELSE current_loc
    END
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
