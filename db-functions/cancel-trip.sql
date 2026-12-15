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
        status = 'available',
        operational_state = 'available'::truck_operational_state
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'false', TRUE);

    IF v_skid_id IS NOT NULL THEN
      UPDATE skids
      SET current_loc = v_trip.skid_origin,
          status = 'available',
          location_verification_status = CASE
            WHEN EXISTS (
              SELECT 1
              FROM geofence_zones
              WHERE type = 'plant'
                AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_trip.skid_origin))
            ) THEN 'in_plant'::skid_location_verification_status
            ELSE 'pending'::skid_location_verification_status
          END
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
        status = 'at_customer',
        operational_state = 'available'::truck_operational_state
    WHERE id = v_movement.truck_id;

    PERFORM set_config('app.trip_cancellation_location_update', 'false', TRUE);

    IF v_skid_id IS NOT NULL THEN
      UPDATE skids
      SET current_loc = v_trip.skid_origin,
          status = 'at_customer',
          location_verification_status = 'pending'
      WHERE id = v_skid_id;
    END IF;
  END IF;
END;
$$;
