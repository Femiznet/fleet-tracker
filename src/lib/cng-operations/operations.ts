import 'server-only';

import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, dbtx, type DbTransaction } from '@fleet/database';
import {
  dispensers,
  skidFillings,
  skids,
  waybills,
  type SkidFilling,
  type Waybill,
} from '@fleet/database/schema';

function decimalInput(
  integerDigits: number,
  decimalPlaces: number,
  allowNegative = false,
) {
  const sign = allowNegative ? '-?' : '';
  const pattern = new RegExp(
    `^${sign}\\d{1,${integerDigits}}(?:\\.\\d{1,${decimalPlaces}})?$`,
  );

  return z
    .union([z.number(), z.string().trim()])
    .transform((value) => String(value))
    .pipe(z.string().regex(pattern, 'Invalid numeric value'));
}

const createSkidFillingSchema = z
  .object({
    skid_number: z.string().trim().min(1).max(100),
    dispenser_number: z.string().trim().min(1).max(100),
    res_pressure: decimalInput(6, 2),
    start_time: z.coerce.date<Date | string | number>().nullable().optional(),
    stop_time: z.coerce.date<Date | string | number>().nullable().optional(),
    initial_kg: decimalInput(9, 3),
    final_kg: decimalInput(9, 3),
  })
  .strict()
  .refine(
    (value) =>
      (value.start_time == null && value.stop_time == null) ||
      (value.start_time != null && value.stop_time != null),
    {
      path: ['stop_time'],
      message: 'Provide both loading times or neither',
    },
  )
  .refine(
    (value) =>
      value.start_time == null ||
      value.stop_time == null ||
      value.stop_time >= value.start_time,
    {
      path: ['stop_time'],
      message: 'Stop time must be on or after start time',
    },
  );

export type CreateSkidFillingInput = z.input<typeof createSkidFillingSchema>;
export type CreateWaybillInput = string;
export type CreateWaybillResult = {
  waybill: Waybill;
  created: boolean;
};

export class CngOperationsError extends Error {
  constructor(
    message: string,
    readonly code:
      'DISPENSER_NOT_FOUND' | 'SKID_NOT_FOUND' | 'SKID_FILLING_NOT_FOUND',
  ) {
    super(message);
    this.name = 'CngOperationsError';
  }
}

type ParsedCreateSkidFillingInput = z.output<typeof createSkidFillingSchema>;

async function createSkidFillingInTransaction(
  input: ParsedCreateSkidFillingInput,
  tx: DbTransaction,
): Promise<SkidFilling> {
  const conn = dbtx(tx);
  const [skid] = await conn
    .select({ id: skids.id })
    .from(skids)
    .where(eq(skids.skidNum, input.skid_number));

  if (!skid) {
    throw new CngOperationsError('Skid not found', 'SKID_NOT_FOUND');
  }

  const [dispenser] = await conn
    .select({ id: dispensers.id })
    .from(dispensers)
    .where(eq(dispensers.dispNo, input.dispenser_number))
    .for('update');

  if (!dispenser) {
    throw new CngOperationsError('Dispenser not found', 'DISPENSER_NOT_FOUND');
  }

  const [filling] = await conn
    .insert(skidFillings)
    .values({
      skidId: skid.id,
      dispenserId: dispenser.id,
      residualPressure: input.res_pressure,
      startTime: input.start_time ?? null,
      stopTime: input.stop_time ?? null,
      initialKg: input.initial_kg,
      finalKg: input.final_kg,
    })
    .returning();

  if (!filling) {
    throw new Error('Skid filling was not created');
  }

  const [updatedDispenser] = await conn
    .update(dispensers)
    .set({ currentKg: input.final_kg })
    .where(eq(dispensers.id, dispenser.id))
    .returning({ id: dispensers.id });

  if (!updatedDispenser) {
    throw new CngOperationsError('Dispenser not found', 'DISPENSER_NOT_FOUND');
  }

  return filling;
}

export async function createSkidFilling(
  input: CreateSkidFillingInput,
  tx?: DbTransaction,
): Promise<SkidFilling> {
  const parsed = createSkidFillingSchema.parse(input);

  if (tx) {
    return createSkidFillingInTransaction(parsed, tx);
  }

  return db.transaction((transaction) =>
    createSkidFillingInTransaction(parsed, transaction),
  );
}

async function createWaybillInTransaction(
  skidFillingId: string,
  tx: DbTransaction,
): Promise<CreateWaybillResult> {
  const conn = dbtx(tx);
  const [filling] = await conn
    .select({ id: skidFillings.id })
    .from(skidFillings)
    .where(eq(skidFillings.id, skidFillingId))
    .for('update');

  if (!filling) {
    throw new CngOperationsError(
      'Skid filling not found',
      'SKID_FILLING_NOT_FOUND',
    );
  }

  const [existingWaybill] = await conn
    .select()
    .from(waybills)
    .where(eq(waybills.skidFillingId, skidFillingId));

  if (existingWaybill) {
    return { waybill: existingWaybill, created: false };
  }

  const [waybill] = await conn
    .insert(waybills)
    .values({ skidFillingId })
    .onConflictDoNothing({ target: waybills.skidFillingId })
    .returning();

  if (!waybill) {
    const [confirmedWaybill] = await conn
      .select()
      .from(waybills)
      .where(eq(waybills.skidFillingId, skidFillingId));

    if (!confirmedWaybill) {
      throw new Error('Waybill was not created or found');
    }

    return { waybill: confirmedWaybill, created: false };
  }

  return { waybill, created: true };
}

export async function createWaybill(
  skidFillingId: CreateWaybillInput,
  tx?: DbTransaction,
): Promise<CreateWaybillResult> {
  const parsedId = z.string().uuid().parse(skidFillingId);

  if (tx) {
    return createWaybillInTransaction(parsedId, tx);
  }

  return db.transaction((transaction) =>
    createWaybillInTransaction(parsedId, transaction),
  );
}

export type CreateSkidFillingAndWaybillResult = {
  filling: SkidFilling;
  waybill: Waybill;
};

export async function createSkidFillingAndWaybill(
  input: CreateSkidFillingInput,
): Promise<CreateSkidFillingAndWaybillResult> {
  return db.transaction(async (tx) => {
    const filling = await createSkidFilling(input, tx);
    const waybill = await createWaybill(filling.id, tx);

    return { filling, waybill: waybill.waybill };
  });
}
