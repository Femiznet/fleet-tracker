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
    SET status = 'in_transit',
        location_verification_status = 'pending'
    WHERE id = v_skid_id;
  END IF;

  RETURN v_restarted_trip_id;
END;
$$;
