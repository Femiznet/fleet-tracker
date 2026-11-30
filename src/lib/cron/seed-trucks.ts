import { insertTrucks } from '@/generated/trucks-feature';
import { getCleanVehicles } from '@/lib/hcltracker/vehicles';

export async function seedTrucksFromHclTracker(): Promise<number> {
  const vehicles = await getCleanVehicles('1', '100');
  const trucksToSeed = vehicles
    .filter(
      (vehicle): vehicle is typeof vehicle & { lat: number; lon: number } =>
        vehicle.lat !== null &&
        vehicle.lon !== null &&
        Number.isFinite(vehicle.lat) &&
        Number.isFinite(vehicle.lon),
    )
    .map((vehicle) => ({
      truckNum: vehicle.plateNumber.trim(),
      lat: vehicle.lat,
      lon: vehicle.lon,
      speed: parseInt(String(vehicle.speed), 10) || 0,
    }));

  const inserted = await insertTrucks(trucksToSeed);
  return inserted.length;
}
