'use server';

import { actionError } from '@/actions/action-result';
import {
  CngOperationsError,
  createSkidFillingAndWaybill,
} from '@/lib/cng-operations';
import type {
  OperationsActionResult,
  OperationsReceipt,
} from '@/lib/cng-operations/ui-types';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import { z } from 'zod';

const operationsInputSchema = z
  .object({
    skid_number: z.string().trim().min(1).max(100),
    dispenser_number: z.string().trim().min(1).max(100),
    res_pressure: z.string().trim().min(1),
    start_time: z.iso.datetime({ offset: true }).nullable(),
    stop_time: z.iso.datetime({ offset: true }).nullable(),
    initial_kg: z.string().trim().min(1),
    final_kg: z.string().trim().min(1),
  })
  .strict();

export async function createOperationsRecordAction(
  input: unknown,
): Promise<OperationsActionResult> {
  const parsed = operationsInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: {
        error: parsed.error.issues[0]?.message ?? 'Invalid operations data.',
      },
    };
  }

  try {
    await requireAuthenticatedUser();
    const result = await createSkidFillingAndWaybill(parsed.data);
    const receipt: OperationsReceipt = {
      fillingId: result.filling.id,
      waybillId: result.waybill.id,
      waybillNumber: result.waybill.waybillNumber,
      orderDate: result.waybill.orderDate,
      loadingStation: result.waybill.loadingStation,
      shipTo: result.waybill.shipTo,
      location: result.waybill.location,
      preparedByName: result.waybill.preparedByName,
      timeCredited: result.waybill.timeCredited?.toISOString() ?? null,
      temperatureC: result.waybill.temperatureC,
      remark: result.waybill.remark,
      skidNumber: parsed.data.skid_number,
      dispenserNumber: parsed.data.dispenser_number,
      residualPressure: result.filling.residualPressure,
      dischargePressure: result.filling.dischargePressure,
      startTime: result.filling.startTime?.toISOString() ?? null,
      stopTime: result.filling.stopTime?.toISOString() ?? null,
      initialKg: result.filling.initialKg,
      finalKg: result.filling.finalKg,
      netKg: result.filling.netKg,
      scmFilled: result.filling.scmFilled,
    };

    return { success: true, data: receipt };
  } catch (error) {
    if (error instanceof CngOperationsError) {
      return { success: false, error: { error: error.message } };
    }

    return {
      success: false,
      error: {
        error: actionError(error, 'Failed to save the Operations record').error,
      },
    };
  }
}