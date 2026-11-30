export function isPlantStatusTruckEligible(truckNum: string) {
  const normalized = truckNum.trim().toUpperCase();
  return normalized.startsWith('T') || normalized.endsWith('LA');
}
