CREATE OR REPLACE FUNCTION cancel_movement(
  p_movement_id UUID,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_movement movements%ROWTYPE;
  v_truck_loc VARCHAR;
  v_reason TEXT;
BEGIN
  v_reason := NULLIF(TRIM(p_reason), '');

  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required';
  END IF;

  IF LENGTH(v_reason) > 500 THEN
    RAISE EXCEPTION 'Cancellation reason must be 500 characters or fewer';
  END IF;

  SELECT *
  INTO v_movement
  FROM movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement not found';
  END IF;

  IF v_movement.status != 'in_progress' THEN
    RAISE EXCEPTION 'Only an in-progress movement can be cancelled';
  END IF;

  SELECT current_loc
  INTO v_truck_loc
  FROM trucks
  WHERE id = v_movement.truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movement truck not found';
  END IF;

  PERFORM 1
  FROM skids
  WHERE id IN (v_movement.skid_id_out, v_movement.skid_id_in)
  ORDER BY id
  FOR UPDATE;

  UPDATE movements
  SET status = 'cancelled',
      closed_at = NOW(),
      cancellation_reason = v_reason
  WHERE id = p_movement_id;

  UPDATE trips
  SET status = 'cancelled'
  WHERE movement_id = p_movement_id
    AND status = 'in_transit';

  UPDATE trucks
  SET status = CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) THEN 'in_transit'::truck_status
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'customer'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) THEN 'at_customer'::truck_status
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'plant'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) AND trucks.status IN ('maintenance', 'standby')
      THEN trucks.status
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'plant'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_truck_loc))
    ) THEN 'available'::truck_status
    ELSE trucks.status
  END,
      operational_state = CASE
        WHEN trucks.operational_state IN ('maintenance', 'standby')
          THEN trucks.operational_state
        ELSE 'available'::truck_operational_state
      END
  WHERE id = v_movement.truck_id;

  UPDATE skids
  SET status = CASE
    WHEN EXISTS (
      SELECT 1
      FROM geofence_zones
      WHERE type = 'customer'
        AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(skids.current_loc))
    ) THEN 'at_customer'::skid_status
    WHEN current_loc IS NOT NULL
      AND TRIM(current_loc) != ''
      AND UPPER(TRIM(current_loc)) != 'PENDING'
    THEN 'available'::skid_status
    ELSE status
  END,
      location_verification_status = CASE
        WHEN EXISTS (
          SELECT 1
          FROM geofence_zones
          WHERE type = 'plant'
            AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(skids.current_loc))
        ) THEN 'in_plant'::skid_location_verification_status
        ELSE 'pending'::skid_location_verification_status
      END
  WHERE id IN (v_movement.skid_id_out, v_movement.skid_id_in)
    AND status = 'in_transit';
END;
$$;
