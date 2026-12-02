import assert from 'node:assert/strict';
import test from 'node:test';
import {
  matchCustomerGeofence,
  type CustomerGeofenceCandidate,
} from './customer-geofence-matcher';

const candidates: CustomerGeofenceCandidate[] = [
  {
    customerId: 'customer-sumal',
    customerName: 'Sumal',
    geofenceName: 'SUMAL',
  },
  {
    customerId: 'customer-mbh',
    customerName: 'MBH Lagos',
    geofenceName: 'MBH LAGOS CUSTOMER',
  },
];

test('matches case and whitespace variants exactly', () => {
  const result = matchCustomerGeofence('  sUmal  ', candidates);

  assert.equal(result.status, 'matched');
  if (result.status === 'matched') {
    assert.equal(result.matchType, 'exact');
    assert.equal(result.candidate.customerId, 'customer-sumal');
  }
});

test('matches a unique token-prefix abbreviation to its canonical geofence', () => {
  const result = matchCustomerGeofence('mbh', candidates);

  assert.equal(result.status, 'matched');
  if (result.status === 'matched') {
    assert.equal(result.matchType, 'prefix');
    assert.equal(result.candidate.geofenceName, 'MBH LAGOS CUSTOMER');
  }
});

test('does not guess when an abbreviation matches multiple geofences', () => {
  const result = matchCustomerGeofence('mbh', [
    ...candidates,
    {
      customerId: 'customer-mbh-east',
      customerName: 'MBH East',
      geofenceName: 'MBH EAST CUSTOMER',
    },
  ]);

  assert.equal(result.status, 'ambiguous');
});

test('does not match short or unknown labels', () => {
  assert.equal(matchCustomerGeofence('mb', candidates).status, 'not_found');
  assert.equal(
    matchCustomerGeofence('unknown', candidates).status,
    'not_found',
  );
});
