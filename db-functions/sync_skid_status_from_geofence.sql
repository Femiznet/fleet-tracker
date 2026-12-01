CREATE OR REPLACE FUNCTION sync_skid_status_from_geofence()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Keep these statuses; location alone should not override them.
  IF NEW.status IN ('maintenance', 'in_transit') THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'customer'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(NEW.current_loc))
  ) THEN
    NEW.status := 'at_customer'::skid_status;

  ELSIF EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type IN ('plant', 'service', 'other')
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(NEW.current_loc))
  ) THEN
    NEW.status := 'available'::skid_status;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_skids_sync_status_from_geofence ON skids;

CREATE TRIGGER trg_skids_sync_status_from_geofence
BEFORE INSERT OR UPDATE OF current_loc ON skids
FOR EACH ROW
EXECUTE FUNCTION sync_skid_status_from_geofence();