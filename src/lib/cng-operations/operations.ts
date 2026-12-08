import 'server-only';

import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@fleet/database';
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

const uuidSchema = z.string().uuid();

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

const createWaybillSchema = z
  .object({
    skid_filling_id: uuidSchema,
  })
  .strict();

export type CreateSkidFillingInput = z.input<typeof createSkidFillingSchema>;
export type CreateWaybillInput = z.input<typeof createWaybillSchema>;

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

export async function createSkidFilling(
  input: CreateSkidFillingInput,
): Promise<SkidFilling> {
  const parsed = createSkidFillingSchema.parse(input);

  return db.transaction(async (tx) => {
    const [skid] = await tx
      .select({ id: skids.id })
      .from(skids)
      .where(eq(skids.skidNum, parsed.skid_number));

    if (!skid) {
      throw new CngOperationsError('Skid not found', 'SKID_NOT_FOUND');
    }

    const [dispenser] = await tx
      .select({ id: dispensers.id })
      .from(dispensers)
      .where(eq(dispensers.dispNo, parsed.dispenser_number))
      .for('update');

    if (!dispenser) {
      throw new CngOperationsError(
        'Dispenser not found',
        'DISPENSER_NOT_FOUND',
      );
    }

    const [filling] = await tx
      .insert(skidFillings)
      .values({
        skidId: skid.id,
        dispenserId: dispenser.id,
        residualPressure: parsed.res_pressure,
        startTime: parsed.start_time ?? null,
        stopTime: parsed.stop_time ?? null,
        initialKg: parsed.initial_kg,
        finalKg: parsed.final_kg,
      })
      .returning();

    if (!filling) {
      throw new Error('Skid filling was not created');
    }

    const [updatedDispenser] = await tx
      .update(dispensers)
      .set({ currentKg: parsed.final_kg })
      .where(eq(dispensers.id, dispenser.id))
      .returning({ id: dispensers.id });

    if (!updatedDispenser) {
      throw new CngOperationsError(
        'Dispenser not found',
        'DISPENSER_NOT_FOUND',
      );
    }

    return filling;
  });
}

export type CreateWaybill = {
  waybill: Waybill;
  created: boolean;
};

export async function createWaybill(
  input: CreateWaybillInput,
): Promise<CreateWaybill> {
  const parsed = createWaybillSchema.parse(input);

  return db.transaction(async (tx) => {
    const [filling] = await tx
      .select({ id: skidFillings.id })
      .from(skidFillings)
      .where(eq(skidFillings.id, parsed.skid_filling_id))
      .for('update');

    if (!filling) {
      throw new CngOperationsError(
        'Skid filling not found',
        'SKID_FILLING_NOT_FOUND',
      );
    }

    const [existingWaybill] = await tx
      .select()
      .from(waybills)
      .where(eq(waybills.skidFillingId, parsed.skid_filling_id));

    if (existingWaybill) {
      return { waybill: existingWaybill, created: false };
    }

    const [waybill] = await tx
      .insert(waybills)
      .values({
        skidFillingId: parsed.skid_filling_id,
      })
      .onConflictDoNothing({ target: waybills.skidFillingId })
      .returning();

    if (!waybill) {
      const [confirmedWaybill] = await tx
        .select()
        .from(waybills)
        .where(eq(waybills.skidFillingId, parsed.skid_filling_id));

      if (!confirmedWaybill) {
        throw new Error('Waybill was not created or found');
      }

      return { waybill: confirmedWaybill, created: false };
    }

    return { waybill, created: true };
  });
}
