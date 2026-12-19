import type { CleanVehicle } from './hcltracker/vehicles';

export interface NormalizedTrackerVehicle {
  truckNum: string;
  lat: number;
  lon: number;
  speed: number;
}

function isValidCoordinate(lat: number | null, lon: number | null): boolean {
  if (lat === null || lon === null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;

  // Reject impossible Earth coordinates
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return false;

  // Reject (0, 0) "Null Island" — common GPS sensor glitch when signal drops
  if (lat === 0 && lon === 0) return false;

  return true;
}

export function normalizeTrackerVehicles(
  vehicles: CleanVehicle[],
): NormalizedTrackerVehicle[] {
  const uniqueByTruckNum = new Map<string, NormalizedTrackerVehicle>();

  for (const vehicle of vehicles) {
    const truckNum = vehicle.plateNumber?.trim().toUpperCase();
    if (!truckNum) continue;

    if (!isValidCoordinate(vehicle.lat, vehicle.lon)) continue;

    const parsedSpeed = parseInt(String(vehicle.speed), 10);
    const speed = Number.isFinite(parsedSpeed) ? Math.max(0, parsedSpeed) : 0;

    // Using a Map automatically deduplicates if the API sends the same truck twice
    uniqueByTruckNum.set(truckNum, {
      truckNum,
      lat: vehicle.lat!,
      lon: vehicle.lon!,
      speed,
    });
  }

  return Array.from(uniqueByTruckNum.values());
}
