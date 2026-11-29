import type { MovementListItem } from '@/generated/movements-feature';

type MovementStatus =
  | 'in_transit'
  | 'at_destination'
  | 'at_plant'
  | 'other'
  | MovementListItem['status']
  | MovementListItem['trips'][number]['status'];

export function getMovementTypeLabel(type: MovementListItem['type']) {
  switch (type) {
    case 'dispatch':
      return 'Dispatch';
    case 'service':
      return 'Service';
    case 'others':
      return 'Other';
    case 'pickup':
      return 'Return to plant';
  }
}

export function getMovementStatusLabel(status: MovementStatus) {
  switch (status) {
    case 'in_transit':
      return 'On the way';
    case 'at_destination':
      return 'At customer';
    case 'at_plant':
      return 'At plant';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Canceled';
    case 'arrived':
      return 'Arrived';
    case 'in_progress':
      return 'In progress';
    default:
      return 'Location not available';
  }
}

export function getStatusBadgeClasses(status: MovementStatus) {
  if (status === 'in_transit') {
    return 'border-[var(--info)]/25 bg-[var(--info)]/10 text-[var(--info)]';
  }
  if (
    status === 'arrived' ||
    status === 'at_destination' ||
    status === 'at_plant' ||
    status === 'completed'
  ) {
    return 'border-[var(--success)]/25 bg-[var(--success)]/10 text-[var(--success)]';
  }
  if (status === 'cancelled') {
    return 'border-[var(--critical)]/25 bg-[var(--critical)]/10 text-[var(--critical)]';
  }
  return 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]';
}

export function getTripRouteLabel(trip: MovementListItem['trips'][number]) {
  if (trip.status === 'arrived') return trip.destination;
  if (trip.status === 'cancelled') return trip.origin;
  return `${trip.origin} → ${trip.destination}`;
}

export function formatMovementTimestamp(timestamp: Date) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(timestamp);
}
