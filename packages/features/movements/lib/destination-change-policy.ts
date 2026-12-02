import type { movements, trips } from '@fleet/database/schema';

type MovementType = (typeof movements.$inferSelect)['type'];
type MovementStatus = (typeof movements.$inferSelect)['status'];
type TripStatus = (typeof trips.$inferSelect)['status'];

export function getDispatchDestinationChangePolicy(
  movementType: MovementType,
  movementStatus: MovementStatus,
  outboundTripStatus: TripStatus | undefined,
):
  | { allowed: true }
  | {
      allowed: false;
      reason: 'dispatch_not_active' | 'outbound_not_in_transit';
    } {
  if (movementType !== 'dispatch' || movementStatus !== 'in_progress') {
    return { allowed: false, reason: 'dispatch_not_active' };
  }

  if (outboundTripStatus !== 'in_transit') {
    return { allowed: false, reason: 'outbound_not_in_transit' };
  }

  return { allowed: true };
}
