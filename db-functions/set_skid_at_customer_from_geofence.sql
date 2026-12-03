CREATE OR REPLACE FUNCTION set_skid_at_customer_from_geofence()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.current_loc IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM geofence_zones
       WHERE type = 'customer'
         AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(NEW.current_loc))
     )
  THEN
    NEW.status := 'at_customer'::skid_status;
    NEW.location_verification_status := 'pending'::skid_location_verification_status;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_skids_customer_geofence_status ON skids;

CREATE TRIGGER trg_skids_customer_geofence_status
BEFORE INSERT OR UPDATE OF current_loc ON skids
FOR EACH ROW
EXECUTE FUNCTION set_skid_at_customer_from_geofence();