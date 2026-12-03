import type { DispatchCustomerResolution } from '@fleet/database/schema';
import type { CustomerGeofenceCandidate } from './customer-geofence-matcher';

export const AUTOMATIC_DISPATCH_REVIEWER_ID =
  'system:automatic-whatsapp-dispatch';

export function getAutomaticDispatchCandidate(
  status: 'ok' | 'needs_review' | 'failed',
  resolution: DispatchCustomerResolution | undefined,
  candidates: CustomerGeofenceCandidate[],
): CustomerGeofenceCandidate | undefined {
  if (status !== 'ok' || resolution?.status !== 'matched') return undefined;

  const customer = candidates.find(
    (candidate) => candidate.customerId === resolution.customerId,
  );
  return customer?.whatsappDispatchMode === 'automatic' ? customer : undefined;
}
