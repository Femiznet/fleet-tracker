import assert from 'node:assert/strict';
import test from 'node:test';
import type { DispatchCustomerResolution } from '@fleet/database/schema';
import type { CustomerGeofenceCandidate } from './customer-geofence-matcher';
import { getAutomaticDispatchCandidate } from './automatic-dispatch';

const automaticCustomer: CustomerGeofenceCandidate = {
  customerId: 'auto-customer',
  customerName: 'Automatic Customer',
  geofenceName: 'AUTO CUSTOMER',
  whatsappDispatchMode: 'automatic',
};

const matchedCustomer: DispatchCustomerResolution = {
  status: 'matched',
  matchType: 'exact',
  customerId: automaticCustomer.customerId,
  customerName: automaticCustomer.customerName,
  geofenceName: automaticCustomer.geofenceName,
};

test('selects only fully parsed messages for automatic customers', () => {
  assert.equal(
    getAutomaticDispatchCandidate('ok', matchedCustomer, [automaticCustomer]),
    automaticCustomer,
  );
});

test('does not automatically dispatch manual or review-needed messages', () => {
  const manualCustomer = {
    ...automaticCustomer,
    whatsappDispatchMode: 'manual' as const,
  };

  assert.equal(
    getAutomaticDispatchCandidate('ok', matchedCustomer, [manualCustomer]),
    undefined,
  );
  assert.equal(
    getAutomaticDispatchCandidate('needs_review', matchedCustomer, [
      automaticCustomer,
    ]),
    undefined,
  );
  assert.equal(
    getAutomaticDispatchCandidate('ok', undefined, [automaticCustomer]),
    undefined,
  );
});
