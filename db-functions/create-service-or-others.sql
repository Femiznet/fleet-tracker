CREATE OR REPLACE FUNCTION create_service_or_others(
  p_type movement_type,
  p_truck_id UUID,
  p_customer_id UUID,
  p_skid_id_out UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_tracking_mode tracking_mode DEFAULT 'live'
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_truck_status truck_status;
  v_skid_status skid_status;
  v_customer_geofence VARCHAR;
  v_movement_id UUID;
BEGIN
  IF p_type NOT IN ('service', 'others') THEN
    RAISE EXCEPTION 'Movement type must be service or others';
  END IF;

  IF p_note IS NULL OR TRIM(p_note) = '' THEN
    RAISE EXCEPTION 'Note is required for service movements';
  END IF;

  SELECT status
  INTO v_truck_status
  FROM trucks
  WHERE id = p_truck_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Truck not found';
  END IF;

  IF v_truck_status != 'maintenance' THEN
    RAISE EXCEPTION 'Truck must be in maintenance for service movements';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM movements
    WHERE status = 'in_progress'
      AND truck_id = p_truck_id
  ) THEN
    RAISE EXCEPTION 'Truck is already assigned to an active movement';
  END IF;

  IF p_skid_id_out IS NOT NULL THEN
    SELECT status
    INTO v_skid_status
    FROM skids
    WHERE id = p_skid_id_out
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Skid not found';
    END IF;

    IF v_skid_status != 'maintenance' THEN
      RAISE EXCEPTION 'Skid must be in maintenance for service movements';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM movements
      WHERE status = 'in_progress'
        AND (skid_id_out = p_skid_id_out OR skid_id_in = p_skid_id_out)
    ) THEN
      RAISE EXCEPTION 'Skid is already assigned to an active movement';
    END IF;
  END IF;

  SELECT geofence_name
  INTO v_customer_geofence
  FROM customers
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF v_customer_geofence IS NULL OR NOT EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'service'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(v_customer_geofence))
  ) THEN
    RAISE EXCEPTION 'Customer geofence must be classified as a service geofence';
  END IF;

  INSERT INTO movements (
    type,
    status,
    tracking_mode,
    truck_id,
    customer_id,
    skid_id_out,
    note
  ) VALUES (
    p_type,
    'in_progress',
    p_tracking_mode,
    p_truck_id,
    p_customer_id,
    p_skid_id_out,
    TRIM(p_note)
  )
  RETURNING id INTO v_movement_id;

  RETURN v_movement_id;
END;
$$;
