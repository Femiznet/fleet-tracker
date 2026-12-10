'use server';

import { actionError } from '@/actions/action-result';
import {
  CngOperationsError,
  createSkidFillingAndWaybill,
  getWaybillDetails,
  listLogisticsOptions,
  listLogisticsWaybills,
  updateLogisticsAndHandoff,
  LogisticsWorkflowError,
} from '@/lib/cng-operations';
import type {
  LogisticsActionResult,
  LogisticsPageDataResult,
  LogisticsOptionsResult,
  LogisticsWaybillsResult,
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

const logisticsInputSchema = z
  .object({
    waybill_id: z.string().uuid(),
    order_date: z.iso.date(),
    loading_station: z.string().trim().min(1).max(255),
    ship_to: z.string().trim().min(1).max(255),
    location: z.string().trim().max(255).nullable(),
    prepared_by_name: z.string().trim().min(1).max(255),
    driver_id: z.string().uuid(),
    truck_id: z.string().uuid(),
    motormate_id: z.string().uuid(),
  })
  .strict();
const logisticsWaybillListSchema = z
  .object({
    search: z.string().trim().max(100).default(''),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(20).default(5),
  })
  .strict();

export async function submitLogisticsAction(
  input: unknown,
): Promise<LogisticsActionResult> {
  const parsed = logisticsInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: {
        error: parsed.error.issues[0]?.message ?? 'Invalid Logistics data.',
      },
    };
  }

  try {
    await requireAuthenticatedUser();
    await updateLogisticsAndHandoff(parsed.data);
    const details = await getWaybillDetails(parsed.data.waybill_id);
    if (!details) {
      throw new Error('The submitted waybill could not be reloaded.');
    }

    const snapshot = details.waybill.operationsSnapshot;
    const active = details.assignments.find(
      (item) => item.assignment.endedAt === null,
    );
    const receipt: OperationsReceipt = {
      ...(snapshot ?? {
        createdAt: details.waybill.createdAt.toISOString(),
        waybillNumber: details.waybill.waybillNumber,
        orderDate: details.waybill.orderDate,
        loadingStation: details.waybill.loadingStation,
        shipTo: details.waybill.shipTo,
        location: details.waybill.location,
        temperatureC: details.waybill.temperatureC,
        remark: details.waybill.remark,
        preparedByName: details.waybill.preparedByName,
        timeCredited: details.waybill.timeCredited?.toISOString() ?? null,
        skidNumber: details.skid.skidNum,
        dispenserNumber: details.dispenser.dispNo,
        residualPressure: details.skidFilling.residualPressure,
        dischargePressure: details.skidFilling.dischargePressure,
        startTime: details.skidFilling.startTime?.toISOString() ?? null,
        stopTime: details.skidFilling.stopTime?.toISOString() ?? null,
        initialKg: details.skidFilling.initialKg,
        finalKg: details.skidFilling.finalKg,
        netKg: details.skidFilling.netKg,
        scmFilled: details.skidFilling.scmFilled,
      }),
      fillingId: details.skidFilling.id,
      waybillId: details.waybill.id,
      driverName: active?.driver.name ?? null,
      truckNumber: active?.truck.truckNum ?? null,
      motormateName: active?.motormate.name ?? null,
    };

    return {
      success: true,
      data: { waybillId: details.waybill.id, snapshot: receipt },
    };
  } catch (error) {
    if (error instanceof LogisticsWorkflowError) {
      return { success: false, error: { error: error.message } };
    }

    return {
      success: false,
      error: {
        error: actionError(error, 'Failed to submit Logistics details').error,
      },
    };
  }
}

export async function listLogisticsPageDataAction(): Promise<LogisticsPageDataResult> {
  try {
    await requireAuthenticatedUser();
    const [options, waybills] = await Promise.all([
      listLogisticsOptions(),
      listLogisticsWaybills(),
    ]);
    return {
      success: true,
      data: { options, waybills: waybills.waybills },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        error: actionError(error, 'Failed to load Logistics data').error,
      },
    };
  }
}

export async function listLogisticsOptionsAction(): Promise<LogisticsOptionsResult> {
  try {
    await requireAuthenticatedUser();
    return { success: true, data: await listLogisticsOptions() };
  } catch (error) {
    return {
      success: false,
      error: {
        error: actionError(error, 'Failed to load Logistics resources').error,
      },
    };
  }
}

export async function listLogisticsWaybillsAction(
  input: unknown,
): Promise<LogisticsWaybillsResult> {
  const parsed = logisticsWaybillListSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: { error: 'Invalid Logistics waybill search.' },
    };
  }

  try {
    await requireAuthenticatedUser();
    return {
      success: true,
      data: await listLogisticsWaybills(parsed.data),
    };
  } catch (error) {
    return {
      success: false,
      error: {
        error: actionError(error, 'Failed to load pending waybills').error,
      },
    };
  }
}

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
    const snapshot = result.waybill.operationsSnapshot;
    if (!snapshot) throw new Error('The saved waybill snapshot is missing.');
    const receipt: OperationsReceipt = {
      ...snapshot,
      fillingId: result.filling.id,
      waybillId: result.waybill.id,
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
