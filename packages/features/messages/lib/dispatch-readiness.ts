import type { DispatchDetails } from '@fleet/database/schema';
import type { CustomerGeofenceMatch } from './customer-geofence-matcher';

const CORE_PARSE_WARNINGS = new Set([
  'missing_truckNumber',
  'missing_skidNumber',
  'missing_customerName',
  'multiple_skidNumbers',
]);

export function getDispatchCoreWarnings(
  details: DispatchDetails,
  customerMatch: CustomerGeofenceMatch,
  parserWarnings: readonly string[],
) {
  const warnings = new Set(
    parserWarnings.filter((warning) => CORE_PARSE_WARNINGS.has(warning)),
  );

  if (!details.truckNumber) warnings.add('missing_truckNumber');
  if (!details.skidNumber) warnings.add('missing_skidNumber');
  if (!details.customerName) warnings.add('missing_customerName');

  if (details.customerName && customerMatch.status === 'not_found') {
    warnings.add('customer_geofence_not_found');
  } else if (customerMatch.status === 'ambiguous') {
    warnings.add('ambiguous_customer_geofence');
  }

  return [...warnings];
}
