-- CREATE OR REPLACE FUNCTION handle_truck_location_update()
-- RETURNS TRIGGER
-- LANGUAGE plpgsql
-- AS $$
-- DECLARE
--   v_movement_id UUID;
--   v_movement_type movement_type;
--   v_tracking_mode tracking_mode;
--   v_active_skid_id UUID;
--   v_skid_origin VARCHAR;
--   v_customer_geofence VARCHAR;
--   v_geofence_type geofence_zone_type;
--   v_has_active_movement BOOLEAN;
-- BEGIN
--   IF current_setting(
--     'app.dispatch_tracking_mode_reconcile_location_update',
--     TRUE
--   ) = 'true' THEN
--     RETURN NEW;
--   END IF;

--   IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
--     AND current_setting('app.trip_cancellation_location_update', TRUE) = 'true'
--   THEN
--     RETURN NEW;
--   END IF;

--   IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
--     OR NEW.gps_current_loc IS DISTINCT FROM OLD.gps_current_loc
--     OR NEW.current_loc_source IS DISTINCT FROM OLD.current_loc_source
--   THEN
--     SELECT EXISTS (
--       SELECT 1
--       FROM movements
--       WHERE truck_id = NEW.id
--         AND status = 'in_progress'
--     )
--     INTO v_has_active_movement;

--     IF NOT v_has_active_movement THEN
--       SELECT type
--       INTO v_geofence_type
--       FROM geofence_zones
--       WHERE UPPER(TRIM(geofence_name)) = UPPER(TRIM(NEW.current_loc))
--       LIMIT 1;

--       IF v_geofence_type IS NULL THEN
--         NEW.status := 'in_transit';
--       ELSIF v_geofence_type = 'customer' THEN
--         NEW.status := 'at_customer';
--       ELSIF v_geofence_type = 'plant'
--         AND NEW.status NOT IN ('maintenance', 'standby')
--       THEN
--         NEW.status := 'available';
--       END IF;

--       RETURN NEW;
--     END IF;

--     SELECT m.id, m.type, m.tracking_mode, COALESCE(m.skid_id_out, m.skid_id_in), c.geofence_name
--     INTO v_movement_id, v_movement_type, v_tracking_mode, v_active_skid_id, v_customer_geofence
--     FROM movements m
--     LEFT JOIN customers c ON c.id = m.customer_id
--     WHERE m.truck_id = NEW.id
--       AND m.type IN ('dispatch', 'pickup')
--       AND m.status = 'in_progress'
--     LIMIT 1;

--     IF NOT FOUND THEN
--       NEW.status := 'in_transit';
--       RETURN NEW;
--     END IF;

--     NEW.status := 'in_transit';

--     -- Retain arrival evidence even while manual tracking controls the displayed location.
--     IF NEW.gps_current_loc IS NOT NULL THEN
--       UPDATE trips
--       SET gps_arrived_at = COALESCE(
--         gps_arrived_at,
--         NEW.location_updated_at,
--         NOW()
--       )
--       WHERE movement_id = v_movement_id
--         AND status != 'cancelled'
--         AND UPPER(TRIM(destination)) = UPPER(TRIM(NEW.gps_current_loc));
--     END IF;

--     IF v_tracking_mode = 'manual' THEN
--       IF TRIM(NEW.current_loc) IS DISTINCT FROM TRIM(OLD.current_loc)
--         AND current_setting('app.manual_dispatch_location_update', TRUE) IS DISTINCT FROM 'true'
--       THEN
--         NEW.current_loc := OLD.current_loc;
--       END IF;
--       IF NEW.current_loc_source IS DISTINCT FROM OLD.current_loc_source
--         AND current_setting('app.manual_dispatch_location_update', TRUE) IS DISTINCT FROM 'true'
--         AND current_setting('app.trip_cancellation_location_update', TRUE) IS DISTINCT FROM 'true'
--       THEN
--         NEW.current_loc_source := OLD.current_loc_source;
--       END IF;
--       RETURN NEW;
--     END IF;

--     IF TRIM(NEW.current_loc) IS NOT DISTINCT FROM TRIM(OLD.current_loc) THEN
--       RETURN NEW;
--     END IF;

--     IF NEW.status IN ('in_transit', 'at_customer') THEN
--       -- Outbound arrival & inbound creation only apply to full roundtrip dispatches
--       IF v_movement_type = 'dispatch' THEN
--         IF TRIM(NEW.current_loc) = TRIM(v_customer_geofence) THEN
--           NEW.status := 'at_customer';

--           UPDATE trips
--           SET status = 'arrived',
--               arrived = TRUE,
--               arrived_at = COALESCE(arrived_at, NOW())
--           WHERE movement_id = v_movement_id
--             AND direction = 'outbound'
--             AND status = 'in_transit';

--         ELSIF TRIM(OLD.current_loc) = TRIM(v_customer_geofence)
--           AND TRIM(NEW.current_loc) != TRIM(v_customer_geofence)
--         THEN
--           NEW.status := 'in_transit';

--           IF v_active_skid_id IS NOT NULL THEN
--             SELECT current_loc
--             INTO v_skid_origin
--             FROM skids
--             WHERE id = v_active_skid_id
--             FOR UPDATE;
--           END IF;

--           INSERT INTO trips (
--             movement_id,
--             status,
--             direction,
--             origin,
--             destination,
--             skid_origin,
--             arrived
--           ) VALUES (
--             v_movement_id,
--             'in_transit',
--             'inbound',
--             OLD.current_loc,
--             'GASTECH PLANT',
--             v_skid_origin,
--             FALSE
--           )
--           ON CONFLICT (movement_id, direction)
--             WHERE status != 'cancelled'
--             DO NOTHING;
--         END IF;
--       END IF;

--       -- Inbound arrival at GASTECH PLANT applies to BOTH 'dispatch' and 'pickup'
--       IF TRIM(NEW.current_loc) = 'GASTECH PLANT' THEN
--         UPDATE trips
--         SET status = 'arrived',
--             arrived = TRUE,
--             arrived_at = COALESCE(arrived_at, NOW())
--         WHERE movement_id = v_movement_id
--           AND direction = 'inbound'
--           AND status = 'in_transit';
--       END IF;

--       -- Record an outbound dispatch arrival on both the truck and its skid.
--       IF v_active_skid_id IS NOT NULL THEN
--         IF v_movement_type = 'dispatch' THEN
--           IF TRIM(NEW.current_loc) = TRIM(v_customer_geofence) THEN
--             UPDATE skids
--             SET current_loc = v_customer_geofence,
--                 status = 'at_customer',
--                 location_verification_status = 'pending'
--             WHERE id = v_active_skid_id
--               AND status = 'in_transit';
--           ELSIF EXISTS (
--             SELECT 1
--             FROM trips
--             WHERE movement_id = v_movement_id
--               AND direction = 'outbound'
--               AND status = 'in_transit'
--           ) THEN
--             UPDATE skids
--             SET current_loc = NEW.current_loc,
--                 location_verification_status = 'pending'
--             WHERE id = v_active_skid_id
--               AND status = 'in_transit';
--           END IF;
--         ELSE
--           UPDATE skids
--           SET current_loc = NEW.current_loc,
--               location_verification_status = 'pending'
--           WHERE id = v_active_skid_id
--             AND status = 'in_transit';
--         END IF;
--       END IF;
--     END IF;

--   END IF;

--   NEW.status := 'in_transit';
--   RETURN NEW;
-- END;
-- $$;


-- -- Attach the trigger to the trucks table
-- DROP TRIGGER IF EXISTS trg_truck_location_update ON trucks;

-- CREATE TRIGGER trg_truck_location_update
-- BEFORE UPDATE OF current_loc, current_loc_source, gps_current_loc ON trucks
-- FOR EACH ROW
-- EXECUTE FUNCTION handle_truck_location_update();
