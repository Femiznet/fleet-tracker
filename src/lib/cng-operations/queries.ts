import 'server-only';

import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@fleet/database';
import {
  dispensers,
  drivers,
  motormates,
  skidFillings,
  skids,
  trucks,
  waybillAssignments,
  waybillStageLogs,
  waybills,
  type Dispenser,
  type Driver,
  type Motormate,
  type Skid,
  type SkidFilling,
  type Truck,
  type WaybillAssignment,
  type Waybill,
  type WaybillStageLog,
} from '@fleet/database/schema';
import type { OperationsReceipt } from './ui-types';

export type OperationsOptions = {
  skids: { skidNum: string }[];
  dispensers: { dispNo: string; currentKg: string }[];
};

export async function listOperationsOptions(): Promise<OperationsOptions> {
  const [skidRows, dispenserRows] = await Promise.all([
    db.select({ skidNum: skids.skidNum }).from(skids).orderBy(asc(skids.skidNum)),
    db
      .select({ dispNo: dispensers.dispNo, currentKg: dispensers.currentKg })
      .from(dispensers)
      .orderBy(asc(dispensers.dispNo)),
  ]);

  return { skids: skidRows, dispensers: dispenserRows };
}

export async function listPendingOperationsWaybills(): Promise<
  OperationsReceipt[]
> {
  const rows = await db
    .select({
      waybill: waybills,
      filling: skidFillings,
      skid: skids,
      dispenser: dispensers,
    })
    .from(waybills)
    .innerJoin(skidFillings, eq(waybills.skidFillingId, skidFillings.id))
    .innerJoin(skids, eq(skidFillings.skidId, skids.id))
    .innerJoin(dispensers, eq(skidFillings.dispenserId, dispensers.id))
    .where(eq(waybills.status, 'operations'))
    .orderBy(asc(waybills.createdAt), asc(waybills.id));

  return rows.map(({ waybill, filling, skid, dispenser }) => {
    const snapshot = waybill.operationsSnapshot ?? {
      createdAt: waybill.createdAt.toISOString(),
      waybillNumber: waybill.waybillNumber,
      orderDate: waybill.orderDate,
      loadingStation: waybill.loadingStation,
      shipTo: waybill.shipTo,
      location: waybill.location,
      temperatureC: waybill.temperatureC,
      remark: waybill.remark,
      preparedByName: waybill.preparedByName,
      timeCredited: waybill.timeCredited?.toISOString() ?? null,
      skidNumber: skid.skidNum,
      dispenserNumber: dispenser.dispNo,
      residualPressure: filling.residualPressure,
      dischargePressure: filling.dischargePressure,
      startTime: filling.startTime?.toISOString() ?? null,
      stopTime: filling.stopTime?.toISOString() ?? null,
      initialKg: filling.initialKg,
      finalKg: filling.finalKg,
      netKg: filling.netKg,
      scmFilled: filling.scmFilled,
    };

    return {
      ...snapshot,
      fillingId: filling.id,
      waybillId: waybill.id,
    };
  });
}

const uuidSchema = z.string().uuid();

export type WaybillDetails = {
  waybill: Waybill;
  skidFilling: SkidFilling;
  skid: Skid;
  dispenser: Dispenser;
  stageLogs: WaybillStageLog[];
  assignments: WaybillAssignmentDetails[];
};

export type WaybillAssignmentDetails = {
  assignment: WaybillAssignment;
  driver: Driver;
  truck: Truck;
  motormate: Motormate;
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

  const assignments = await db
    .select({
      assignment: waybillAssignments,
      driver: drivers,
      truck: trucks,
      motormate: motormates,
    })
    .from(waybillAssignments)
    .innerJoin(drivers, eq(waybillAssignments.driverId, drivers.id))
    .innerJoin(trucks, eq(waybillAssignments.truckId, trucks.id))
    .innerJoin(motormates, eq(waybillAssignments.motormateId, motormates.id))
    .where(eq(waybillAssignments.waybillId, id))
    .orderBy(asc(waybillAssignments.assignedAt), asc(waybillAssignments.id));

  return {
    waybill: first.waybill,
    skidFilling: first.skidFilling,
    skid: first.skid,
    dispenser: first.dispenser,
    stageLogs: rows.flatMap((row) => (row.stageLog ? [row.stageLog] : [])),
    assignments,
  };
}
