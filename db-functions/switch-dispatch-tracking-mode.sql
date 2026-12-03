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
          status = 'in_transit',
          location_verification_status = 'pending'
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
            status = 'at_customer',
            location_verification_status = 'pending'
        WHERE id = v_movement.skid_id_out;
      ELSE
        UPDATE skids
        SET current_loc = v_truck_loc,
            location_verification_status = 'pending',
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
            status = 'at_customer',
            location_verification_status = 'pending'
        WHERE id = v_movement.skid_id_out;
      ELSIF v_at_customer THEN
        UPDATE trucks
        SET status = 'at_customer'
        WHERE id = v_movement.truck_id;

        UPDATE skids
        SET current_loc = v_customer_geofence,
            status = 'at_customer',
            location_verification_status = 'pending'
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
            status = 'at_customer',
            location_verification_status = 'pending'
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
