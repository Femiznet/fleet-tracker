CREATE OR REPLACE FUNCTION sync_skid_location_verification_from_plant_geofence()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.current_loc IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM geofence_zones
       WHERE type = 'plant'
         AND UPPER(TRIM(geofence_name)) = 'GASTECH PLANT'
         AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(NEW.current_loc))
     )
  THEN
    NEW.location_verification_status := 'in_plant'::skid_location_verification_status;
  ELSE
    NEW.location_verification_status := 'pending'::skid_location_verification_status;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_skids_location_verification_from_plant_geofence ON skids;
--> statement-breakpoint
CREATE TRIGGER trg_skids_location_verification_from_plant_geofence
BEFORE INSERT OR UPDATE OF current_loc, location_verification_status ON skids
FOR EACH ROW
EXECUTE FUNCTION sync_skid_location_verification_from_plant_geofence();
--> statement-breakpoint
UPDATE skids
SET location_verification_status = 'in_plant'
WHERE location_verification_status IS DISTINCT FROM 'in_plant'
  AND EXISTS (
    SELECT 1
    FROM geofence_zones
    WHERE type = 'plant'
      AND UPPER(TRIM(geofence_name)) = 'GASTECH PLANT'
      AND UPPER(TRIM(geofence_name)) = UPPER(TRIM(skids.current_loc))
  );