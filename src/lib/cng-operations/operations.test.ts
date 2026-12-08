import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';

config({ path: '.env.local' });

if (
  process.env.MODE !== 'dev' ||
  process.env.ENVIRONMENT !== 'development' ||
  !process.env.DEV_DATABASE_URL
) {
  throw new Error(
    'CNG operations integration tests require the development database configuration',
  );
}

test('creates an Operations waybill from a completed skid filling', async () => {
  const [{ db }, { dispensers, skids }] = await Promise.all([
    import('@fleet/database'),
    import('@fleet/database/schema'),
  ]);
  const { createSkidFillingAndWaybill, createWaybill } =
    await import('./operations');

  await db.insert(skids).values({ skidNum: '0000' }).onConflictDoNothing();
  await db.insert(dispensers).values({ dispNo: '1' }).onConflictDoNothing();

  const [skid] = await db
    .select({ id: skids.id })
    .from(skids)
    .where(eq(skids.skidNum, '0000'));
  const [dispenser] = await db
    .select({ id: dispensers.id })
    .from(dispensers)
    .where(eq(dispensers.dispNo, '1'));

  assert.ok(skid, 'Test skid 0000 should exist');
  assert.ok(dispenser, 'Test dispenser 1 should exist');

  const result = await createSkidFillingAndWaybill({
    skid_number: '0000',
    dispenser_number: '1',
    res_pressure: '15',
    start_time: new Date('2026-12-08T02:00:00+01:00'),
    stop_time: new Date('2026-12-08T04:00:00+01:00'),
    initial_kg: '12345',
    final_kg: '19345',
  });

  assert.equal(result.filling.initialKg, '12345.000');
  assert.equal(result.filling.finalKg, '19345.000');
  assert.equal(result.filling.netKg, '7000.000');
  assert.equal(result.filling.scmFilled, '9800.000');
  assert.equal(result.waybill.skidFillingId, result.filling.id);
  assert.equal(result.waybill.status, 'operations');

  const repeatedWaybill = await createWaybill(result.filling.id);
  assert.equal(repeatedWaybill.created, false);
  assert.equal(repeatedWaybill.waybill.id, result.waybill.id);
});

test('rejects invalid Operations references and times without writing a filling', async () => {
  const [{ db }, schema] = await Promise.all([
    import('@fleet/database'),
    import('@fleet/database/schema'),
  ]);
  const { CngOperationsError, createSkidFilling } =
    await import('./operations');

  const [skid] = await db
    .select({ id: schema.skids.id })
    .from(schema.skids)
    .where(eq(schema.skids.skidNum, '0000'));
  const [dispenser] = await db
    .select({
      id: schema.dispensers.id,
      currentKg: schema.dispensers.currentKg,
    })
    .from(schema.dispensers)
    .where(eq(schema.dispensers.dispNo, '1'));

  assert.ok(skid, 'Test skid 0000 should exist');
  assert.ok(dispenser, 'Test dispenser 1 should exist');

  const existingFillings = await db
    .select({ id: schema.skidFillings.id })
    .from(schema.skidFillings)
    .where(eq(schema.skidFillings.skidId, skid.id));
  const missingDispenser = `MISSING-${randomUUID()}`;

  await assert.rejects(
    () =>
      createSkidFilling({
        skid_number: `MISSING-${randomUUID()}`,
        dispenser_number: '1',
        res_pressure: '15',
        initial_kg: '12345',
        final_kg: '19345',
      }),
    (error: unknown) =>
      error instanceof CngOperationsError && error.code === 'SKID_NOT_FOUND',
  );

  await assert.rejects(
    () =>
      createSkidFilling({
        skid_number: '0000',
        dispenser_number: missingDispenser,
        res_pressure: '15',
        initial_kg: '12345',
        final_kg: '19345',
      }),
    (error: unknown) =>
      error instanceof CngOperationsError &&
      error.code === 'DISPENSER_NOT_FOUND',
  );

  await assert.rejects(
    () =>
      createSkidFilling({
        skid_number: '0000',
        dispenser_number: '1',
        res_pressure: '15',
        start_time: new Date('2026-12-08T04:00:00+01:00'),
        stop_time: new Date('2026-12-08T02:00:00+01:00'),
        initial_kg: '12345',
        final_kg: '19345',
      }),
    (error: unknown) => error instanceof Error && error.name === 'ZodError',
  );

  const resultingFillings = await db
    .select({ id: schema.skidFillings.id })
    .from(schema.skidFillings)
    .where(eq(schema.skidFillings.skidId, skid.id));
  const [resultingDispenser] = await db
    .select({ currentKg: schema.dispensers.currentKg })
    .from(schema.dispensers)
    .where(eq(schema.dispensers.id, dispenser.id));

  assert.equal(resultingFillings.length, existingFillings.length);
  assert.equal(resultingDispenser.currentKg, dispenser.currentKg);
});
