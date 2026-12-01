CREATE OR REPLACE FUNCTION create_arrival_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'arrived'
    AND OLD.status IS DISTINCT FROM NEW.status
  THEN
    INSERT INTO arrival_notifications (
      movement_id,
      trip_id,
      direction,
      truck_num,
      destination,
      tracking_mode,
      arrived_at
    )
    SELECT
      m.id,
      NEW.id,
      NEW.direction,
      t.truck_num,
      NEW.destination,
      m.tracking_mode,
      COALESCE(NEW.arrived_at, NOW())
    FROM movements m
    INNER JOIN trucks t ON t.id = m.truck_id
    WHERE m.id = NEW.movement_id
      AND m.type IN ('dispatch', 'pickup');
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_create_arrival_notification ON trips;

CREATE TRIGGER trg_create_arrival_notification
AFTER UPDATE OF status ON trips
FOR EACH ROW
EXECUTE FUNCTION create_arrival_notification();
