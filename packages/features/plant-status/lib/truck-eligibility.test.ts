import assert from 'node:assert/strict';
import test from 'node:test';
import { isPlantStatusTruckEligible } from './truck-eligibility';

test('accepts truck numbers starting with T or ending with LA', () => {
  assert.equal(isPlantStatusTruckEligible('T-25532LA'), true);
  assert.equal(isPlantStatusTruckEligible('T-25532'), true);
  assert.equal(isPlantStatusTruckEligible('AKD 739LA'), true);
  assert.equal(isPlantStatusTruckEligible(' akd 739la '), true);
  assert.equal(isPlantStatusTruckEligible('AKD 739 JV'), false);
  assert.equal(isPlantStatusTruckEligible(''), false);
});
