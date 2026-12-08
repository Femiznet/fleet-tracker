import 'server-only';

import { asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@fleet/database';
import {
  dispensers,
  skidFillings,
  skids,
  waybillStageLogs,
  waybillStageLogTypeEnum,
  waybills,
  type Dispenser,
  type Skid,
  type SkidFilling,
  type Waybill,
  type WaybillStageLog,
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
    skid_id: uuidSchema,
    dispenser_id: uuidSchema,
    res_pressure: decimalInput(6, 2),
    discharge_pressure: decimalInput(6, 2).optional(),
    start_time: z.coerce.date(),
    stop_time: z.coerce.date(),
    initial_kg: decimalInput(9, 3),
    final_kg: decimalInput(9, 3),
  })
  .strict()
  .refine((value) => value.stop_time >= value.start_time, {
    path: ['stop_time'],
    message: 'Stop time must be on or after start time',
  });

const initialHandoffSchema = z
  .object({
    stage: z.enum(waybillStageLogTypeEnum.enumValues),
    department_stage: z.string().trim().max(100).nullable().optional(),
    name_on_duty: z.string().trim().max(255).nullable().optional(),
    stage_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    stage_time: z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2}(?:\.\d+)?)?$/)
      .nullable()
      .optional(),
    signature_url: z.string().trim().nullable().optional(),
    total_time: z.string().trim().nullable().optional(),
  })
  .strict();

const createWaybillSchema = z
  .object({
    skid_filling_id: uuidSchema,
    temperature_c: decimalInput(6, 2, true).optional(),
    remark: z.string().trim().max(2000).nullable().optional(),
    prepared_by_name: z.string().trim().max(255).nullable().optional(),
    prepared_by_signature_url: z.string().trim().nullable().optional(),
    time_credited: z.coerce.date().nullable().optional(),
    initial_handoff: initialHandoffSchema.optional(),
  })
  .strict();

export class CngOperationsError extends Error {
  constructor(
    message: string,
    readonly code: 'DISPENSER_NOT_FOUND' | 'SKID_FILLING_NOT_FOUND',
  ) {
    super(message);
    this.name = 'CngOperationsError';
  }
}

export async function createSkidFilling(input: unknown): Promise<SkidFilling> {
  const parsed = createSkidFillingSchema.parse(input);

  return db.transaction(async (tx) => {
    const [dispenser] = await tx
      .select({ id: dispensers.id })
      .from(dispensers)
      .where(eq(dispensers.id, parsed.dispenser_id))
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
        skidId: parsed.skid_id,
        dispenserId: parsed.dispenser_id,
        residualPressure: parsed.res_pressure,
        ...(parsed.discharge_pressure !== undefined
          ? { dischargePressure: parsed.discharge_pressure }
          : {}),
        startTime: parsed.start_time,
        stopTime: parsed.stop_time,
        totalTime: sql`${parsed.stop_time}::timestamptz - ${parsed.start_time}::timestamptz`,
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
      .where(eq(dispensers.id, parsed.dispenser_id))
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

export type CreateOrConfirmWaybillResult = {
  waybill: Waybill;
  created: boolean;
};

export async function createOrConfirmWaybillFromFilling(
  input: unknown,
): Promise<CreateOrConfirmWaybillResult> {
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
        status: 'operations',
        ...(parsed.temperature_c !== undefined
          ? { temperatureC: parsed.temperature_c }
          : {}),
        remark: parsed.remark ?? null,
        preparedByName: parsed.prepared_by_name ?? null,
        preparedBySignatureUrl: parsed.prepared_by_signature_url ?? null,
        timeCredited: parsed.time_credited ?? null,
        waybillNumber: null,
        orderDate: null,
        loadingStation: null,
        shipTo: null,
        location: null,
        driverName: null,
        lorryNumber: null,
        driverSignatureUrl: null,
        departureTime: null,
        authorizingSignatureUrl: null,
        goodsReceivedBy: null,
        receivedAt: null,
        receiverSignatureUrl: null,
        bottomRemark: null,
        motorMate: null,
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

    if (parsed.initial_handoff) {
      const handoff = parsed.initial_handoff;
      await tx.insert(waybillStageLogs).values({
        waybillId: waybill.id,
        stage: handoff.stage,
        departmentStage: handoff.department_stage ?? null,
        nameOnDuty: handoff.name_on_duty ?? null,
        stageDate: handoff.stage_date ?? null,
        stageTime: handoff.stage_time ?? null,
        signatureUrl: handoff.signature_url ?? null,
        totalTime: handoff.total_time ?? null,
      });
    }

    return { waybill, created: true };
  });
}

export type WaybillDetails = {
  waybill: Waybill;
  skidFilling: SkidFilling;
  skid: Skid;
  dispenser: Dispenser;
  stageLogs: WaybillStageLog[];
};

export async function getWaybillDetails(
  waybillId: string,
): Promise<WaybillDetails | null> {
  const id = uuidSchema.parse(waybillId);
  const rows = await db
    .select({
      waybill: waybills,
      skidFilling: skidFillings,
      skid: skids,
      dispenser: dispensers,
      stageLog: waybillStageLogs,
    })
    .from(waybills)
    .innerJoin(skidFillings, eq(waybills.skidFillingId, skidFillings.id))
    .innerJoin(skids, eq(skidFillings.skidId, skids.id))
    .innerJoin(dispensers, eq(skidFillings.dispenserId, dispensers.id))
    .leftJoin(waybillStageLogs, eq(waybillStageLogs.waybillId, waybills.id))
    .where(eq(waybills.id, id))
    .orderBy(
      asc(waybillStageLogs.stageDate),
      asc(waybillStageLogs.stageTime),
      asc(waybillStageLogs.id),
    );

  const first = rows[0];
  if (!first) return null;

  return {
    waybill: first.waybill,
    skidFilling: first.skidFilling,
    skid: first.skid,
    dispenser: first.dispenser,
    stageLogs: rows.flatMap((row) => (row.stageLog ? [row.stageLog] : [])),
  };
}
