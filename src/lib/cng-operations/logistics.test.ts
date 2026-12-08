import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { config } from 'dotenv';
import { and, desc, eq } from 'drizzle-orm';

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

type LogisticsResourceIds = {
  driver_id: string;
  truck_id: string;
  motormate_id: string;
};

function logisticsInput(
  waybillId: string,
  resources: LogisticsResourceIds = {
    driver_id: randomUUID(),
    truck_id: randomUUID(),
    motormate_id: randomUUID(),
  },
) {
  return {
    waybill_id: waybillId,
    order_date: '2027-01-01',
    loading_station: 'GASTECH',
    ship_to: 'OLAK',
    location: null,
    prepared_by_name: 'AJUWON',
    ...resources,
  };
}

async function createWaybillFixture() {
  const [{ db }, schema] = await Promise.all([
    import('@fleet/database'),
    import('@fleet/database/schema'),
  ]);
  const { createSkidFillingAndWaybill } = await import('./operations');

  await db
    .insert(schema.skids)
    .values({ skidNum: '0000' })
    .onConflictDoNothing();
  await db
    .insert(schema.dispensers)
    .values({ dispNo: '1' })
    .onConflictDoNothing();

  const { waybill } = await createSkidFillingAndWaybill({
    skid_number: '0000',
    dispenser_number: '1',
    res_pressure: '15',
    initial_kg: '12345',
    final_kg: '19345',
  });

  return { db, schema, waybill };
}

async function createResourceFixture() {
  const [{ db }, schema] = await Promise.all([
    import('@fleet/database'),
    import('@fleet/database/schema'),
  ]);
  const suffix = randomUUID();
  const [driver] = await db
    .insert(schema.drivers)
    .values({ name: `LOGISTICS_TEST_DRIVER_${suffix}` })
    .returning({ id: schema.drivers.id });
  const [truck] = await db
    .insert(schema.trucks)
    .values({
      truckNum: `LOGISTICS_TEST_TRUCK_${suffix}`,
      lat: 0,
      lon: 0,
      speed: 0,
    })
    .returning({ id: schema.trucks.id });
  const [motormate] = await db
    .insert(schema.motormates)
    .values({ name: `LOGISTICS_TEST_MOTORMATE_${suffix}` })
    .returning({ id: schema.motormates.id });

  assert.ok(driver);
  assert.ok(truck);
  assert.ok(motormate);

  return {
    driver_id: driver.id,
    truck_id: truck.id,
    motormate_id: motormate.id,
  };
}

test('fills the Logistics fields for the waybill created for skid 0000', async () => {
  const [{ db }, schema] = await Promise.all([
    import('@fleet/database'),
    import('@fleet/database/schema'),
  ]);
  const { updateLogisticsDetails } = await import('./logistics');

  const [waybill] = await db
    .select({ id: schema.waybills.id })
    .from(schema.waybills)
    .innerJoin(
      schema.skidFillings,
      eq(schema.waybills.skidFillingId, schema.skidFillings.id),
    )
    .innerJoin(schema.skids, eq(schema.skidFillings.skidId, schema.skids.id))
    .where(
      and(
        eq(schema.skids.skidNum, '0000'),
        eq(schema.skidFillings.initialKg, '12345.000'),
        eq(schema.skidFillings.finalKg, '19345.000'),
        eq(
          schema.skidFillings.startTime,
          new Date('2026-12-08T02:00:00+01:00'),
        ),
      ),
    )
    .orderBy(desc(schema.waybills.id))
    .limit(1);

  assert.ok(waybill, 'The waybill from Test 1 should exist');

  const [driver] = await db
    .insert(schema.drivers)
    .values({ name: 'EMMANUEL' })
    .onConflictDoNothing()
    .returning({ id: schema.drivers.id });
  const [truck] = await db
    .insert(schema.trucks)
    .values({ truckNum: 'T-12345LA', lat: 0, lon: 0, speed: 0 })
    .onConflictDoNothing()
    .returning({ id: schema.trucks.id });
  const [motormate] = await db
    .insert(schema.motormates)
    .values({ name: 'FEMI' })
    .onConflictDoNothing()
    .returning({ id: schema.motormates.id });

  const existingDriver =
    driver ??
    (
      await db
        .select({ id: schema.drivers.id })
        .from(schema.drivers)
        .where(eq(schema.drivers.name, 'EMMANUEL'))
    )[0];
  const existingTruck =
    truck ??
    (
      await db
        .select({ id: schema.trucks.id })
        .from(schema.trucks)
        .where(eq(schema.trucks.truckNum, 'T-12345LA'))
    )[0];
  const existingMotormate =
    motormate ??
    (
      await db
        .select({ id: schema.motormates.id })
        .from(schema.motormates)
        .where(eq(schema.motormates.name, 'FEMI'))
    )[0];

  assert.ok(existingDriver, 'Driver EMMANUEL should exist');
  assert.ok(existingTruck, 'Truck T-12345LA should exist');
  assert.ok(existingMotormate, 'Motormate FEMI should exist');

  const input = {
    waybill_id: waybill.id,
    order_date: '2027-01-01',
    loading_station: 'GASTECH',
    ship_to: 'OLAK',
    location: null,
    prepared_by_name: 'AJUWON',
    driver_id: existingDriver.id,
    truck_id: existingTruck.id,
    motormate_id: existingMotormate.id,
  };

  const updatedWaybill = await updateLogisticsDetails(input);

  assert.equal(updatedWaybill.orderDate, '2027-01-01');
  assert.equal(updatedWaybill.loadingStation, 'GASTECH');
  assert.equal(updatedWaybill.shipTo, 'OLAK');
  assert.equal(updatedWaybill.location, null);
  assert.equal(updatedWaybill.preparedByName, 'AJUWON');
});

test('rejects invalid, missing, and out-of-stage Logistics updates', async () => {
  const { db, schema, waybill } = await createWaybillFixture();
  const { LogisticsWorkflowError, updateLogisticsDetails } =
    await import('./logistics');
  const input = logisticsInput(waybill.id);

  await assert.rejects(
    () => updateLogisticsDetails({ ...input, ship_to: ' ' }),
    (error: unknown) => error instanceof Error && error.name === 'ZodError',
  );

  await assert.rejects(
    () =>
      updateLogisticsDetails({
        ...input,
        waybill_id: randomUUID(),
      }),
    (error: unknown) =>
      error instanceof LogisticsWorkflowError &&
      error.code === 'WAYBILL_NOT_FOUND',
  );

  await db
    .update(schema.waybills)
    .set({ status: 'erp' })
    .where(eq(schema.waybills.id, waybill.id));

  await assert.rejects(
    () => updateLogisticsDetails(input),
    (error: unknown) =>
      error instanceof LogisticsWorkflowError &&
      error.code === 'WAYBILL_NOT_AT_LOGISTICS',
  );

  const [unchangedWaybill] = await db
    .select({
      status: schema.waybills.status,
      shipTo: schema.waybills.shipTo,
      preparedByName: schema.waybills.preparedByName,
    })
    .from(schema.waybills)
    .where(eq(schema.waybills.id, waybill.id));

  assert.equal(unchangedWaybill.status, 'erp');
  assert.equal(unchangedWaybill.shipTo, null);
  assert.equal(unchangedWaybill.preparedByName, null);
});

test('rejects conflicting and unavailable resources without saving Logistics details', async () => {
  const source = await createWaybillFixture();
  const target = await createWaybillFixture();
  const resources = await createResourceFixture();
  const { AssignmentError, assignWaybillResources } =
    await import('./assignments');
  const { updateLogisticsDetails } = await import('./logistics');

  await assignWaybillResources({
    waybill_id: source.waybill.id,
    driver_id: resources.driver_id,
    truck_id: resources.truck_id,
    motormate_id: resources.motormate_id,
  });

  await assert.rejects(
    () => updateLogisticsDetails(logisticsInput(target.waybill.id, resources)),
    (error: unknown) =>
      error instanceof AssignmentError &&
      error.code === 'RESOURCE_ALREADY_ASSIGNED',
  );

  const [unchangedTarget] = await target.db
    .select({
      status: target.schema.waybills.status,
      shipTo: target.schema.waybills.shipTo,
      preparedByName: target.schema.waybills.preparedByName,
    })
    .from(target.schema.waybills)
    .where(eq(target.schema.waybills.id, target.waybill.id));
  const targetAssignments = await target.db
    .select({ id: target.schema.waybillAssignments.id })
    .from(target.schema.waybillAssignments)
    .where(eq(target.schema.waybillAssignments.waybillId, target.waybill.id));

  assert.equal(unchangedTarget.status, 'operations');
  assert.equal(unchangedTarget.shipTo, null);
  assert.equal(unchangedTarget.preparedByName, null);
  assert.equal(targetAssignments.length, 0);

  const unavailableTarget = await createWaybillFixture();
  const unavailableResources = await createResourceFixture();
  await unavailableTarget.db
    .update(unavailableTarget.schema.trucks)
    .set({ status: 'maintenance' })
    .where(
      eq(unavailableTarget.schema.trucks.id, unavailableResources.truck_id),
    );

  await assert.rejects(
    () =>
      updateLogisticsDetails(
        logisticsInput(unavailableTarget.waybill.id, unavailableResources),
      ),
    (error: unknown) =>
      error instanceof AssignmentError && error.code === 'TRUCK_UNAVAILABLE',
  );

  const [unchangedUnavailableTarget] = await unavailableTarget.db
    .select({
      status: unavailableTarget.schema.waybills.status,
      shipTo: unavailableTarget.schema.waybills.shipTo,
      preparedByName: unavailableTarget.schema.waybills.preparedByName,
    })
    .from(unavailableTarget.schema.waybills)
    .where(
      eq(unavailableTarget.schema.waybills.id, unavailableTarget.waybill.id),
    );

  assert.equal(unchangedUnavailableTarget.status, 'operations');
  assert.equal(unchangedUnavailableTarget.shipTo, null);
  assert.equal(unchangedUnavailableTarget.preparedByName, null);
});
