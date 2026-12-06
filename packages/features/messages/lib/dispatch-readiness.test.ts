import assert from 'node:assert/strict';
import test from 'node:test';
import type { DispatchDetails } from '@fleet/database/schema';
import type { CustomerGeofenceMatch } from './customer-geofence-matcher';
import { getDispatchCoreWarnings } from './dispatch-readiness';

const details: DispatchDetails = {
  truckNumber: 'T123',
  skidNumber: 'SKD123',
  customerName: 'Sumal',
  driverName: null,
  dateOut: null,
  timeOut: null,
  driverContact: null,
};

const matchedCustomer: CustomerGeofenceMatch = {
  status: 'matched',
  matchType: 'exact',
  candidate: {
    customerId: 'customer-1',
    customerName: 'Sumal',
    geofenceName: 'SUMAL',
    whatsappDispatchMode: 'automatic',
  },
};

test('ignores optional-field warnings when core fields and geofence match', () => {
  assert.deepEqual(
    getDispatchCoreWarnings(details, matchedCustomer, [
      'missing_driverName',
      'trucks_unparsed',
    ]),
    [],
  );
});

test('requires truck, skid, and a matched customer geofence', () => {
  assert.deepEqual(
    getDispatchCoreWarnings(
      { ...details, truckNumber: null, skidNumber: null },
      { status: 'not_found' },
      ['missing_truckNumber', 'missing_skidNumber', 'missing_driverName'],
    ),
    [
      'missing_truckNumber',
      'missing_skidNumber',
      'customer_geofence_not_found',
    ],
  );
});

test('keeps multiple skid values in human review', () => {
  assert.deepEqual(
    getDispatchCoreWarnings(details, matchedCustomer, [
      'multiple_skidNumbers',
      'missing_driverName',
    ]),
    ['multiple_skidNumbers'],
  );
});
