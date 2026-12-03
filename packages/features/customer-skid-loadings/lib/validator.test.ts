import assert from 'node:assert/strict';
import test from 'node:test';
import { createCustomerSkidLoadingSchema } from './validator';

const customerSkid = {
  customerName: 'Test Customer',
  skidNum: '12345',
};

test('customer skid creation defaults to empty and accepts an initial state', () => {
  const defaultState = createCustomerSkidLoadingSchema.safeParse(customerSkid);
  const loadedState = createCustomerSkidLoadingSchema.safeParse({
    ...customerSkid,
    state: 'loaded',
  });

  assert.equal(defaultState.success, true);
  if (defaultState.success) assert.equal(defaultState.data.state, 'empty');

  assert.equal(loadedState.success, true);
  if (loadedState.success) assert.equal(loadedState.data.state, 'loaded');
});

test('customer skid creation rejects company-only states', () => {
  const result = createCustomerSkidLoadingSchema.safeParse({
    ...customerSkid,
    state: 'maintenance',
  });

  assert.equal(result.success, false);
});
