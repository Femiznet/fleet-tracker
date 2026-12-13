import assert from 'node:assert/strict';
import test from 'node:test';
import { getBulkCloseDecision } from './bulk-close-policy';

const now = new Date('2026-12-13T16:00:00.000Z');

test('finishes a live movement at the plant with fresh GPS', () => {
  assert.equal(
    getBulkCloseDecision({
      type: 'dispatch',
      trackingMode: 'live',
      gpsCurrentLocation: ' Gastech Plant ',
      gpsLocationUpdatedAt: new Date(now.getTime() - 60_000),
      manualPlantArrivalConfirmed: false,
      now,
    }),
    'complete',
  );
});

test('cancels a live movement when GPS is stale or not at the plant', () => {
  for (const input of [
    {
      gpsCurrentLocation: 'GASTECH PLANT',
      gpsLocationUpdatedAt: new Date(now.getTime() - 6 * 60_000),
    },
    {
      gpsCurrentLocation: 'Customer Site',
      gpsLocationUpdatedAt: new Date(now.getTime() - 60_000),
    },
  ]) {
    assert.equal(
      getBulkCloseDecision({
        type: 'dispatch',
        trackingMode: 'live',
        ...input,
        manualPlantArrivalConfirmed: false,
        now,
      }),
      'cancel',
    );
  }
});

test('requires a manual plant-arrival confirmation to finish', () => {
  const input = {
    type: 'pickup' as const,
    trackingMode: 'manual' as const,
    gpsCurrentLocation: 'GASTECH PLANT',
    gpsLocationUpdatedAt: now,
    now,
  };

  assert.equal(
    getBulkCloseDecision({
      ...input,
      manualPlantArrivalConfirmed: false,
    }),
    'cancel',
  );
  assert.equal(
    getBulkCloseDecision({
      ...input,
      manualPlantArrivalConfirmed: true,
    }),
    'complete',
  );
});

test('cancels service and other movements even when plant arrival is confirmed', () => {
  for (const type of ['service', 'others'] as const) {
    assert.equal(
      getBulkCloseDecision({
        type,
        trackingMode: 'manual',
        gpsCurrentLocation: 'GASTECH PLANT',
        gpsLocationUpdatedAt: now,
        manualPlantArrivalConfirmed: true,
        now,
      }),
      'cancel',
    );
  }
});
