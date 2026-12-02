import assert from 'node:assert/strict';
import test from 'node:test';
import { createCustomerSchema, updateCustomerSchema } from './validator';

test('customer create and update schemas accept supported WhatsApp modes', () => {
  const created = createCustomerSchema.safeParse({
    name: 'Test Customer',
    type: 'waybill',
    whatsappDispatchMode: 'automatic',
  });
  const updated = updateCustomerSchema.safeParse({
    whatsappDispatchMode: 'manual',
  });

  assert.equal(created.success, true);
  assert.equal(updated.success, true);
});

test('customer schemas reject unsupported WhatsApp modes', () => {
  const created = createCustomerSchema.safeParse({
    name: 'Test Customer',
    type: 'waybill',
    whatsappDispatchMode: 'auto',
  });
  const updated = updateCustomerSchema.safeParse({
    whatsappDispatchMode: 'auto',
  });

  assert.equal(created.success, false);
  assert.equal(updated.success, false);
});
