export function getDefaultReturningFromGeofenceId(
  currentLocation: string,
  geofences: readonly { id: string; name: string }[],
) {
  const normalizedLocation = currentLocation.trim().toUpperCase();
  if (
    !normalizedLocation ||
    normalizedLocation === 'UNKNOWN' ||
    normalizedLocation === 'PENDING'
  ) {
    return '';
  }

  return (
    geofences.find(
      (geofence) => geofence.name.trim().toUpperCase() === normalizedLocation,
    )?.id ?? ''
  );
}
