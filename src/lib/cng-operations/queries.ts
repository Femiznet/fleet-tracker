import 'server-only';

import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
} from 'drizzle-orm';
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
import type {
  LogisticsOptions,
  LogisticsWaybillSummary,
  OperationsReceipt,
} from './ui-types';

export type OperationsOptions = {
  skids: { skidNum: string }[];
  dispensers: { dispNo: string; currentKg: string }[];
};

export async function listOperationsOptions(): Promise<OperationsOptions> {
  const [skidRows, dispenserRows] = await Promise.all([
    db
      .select({ skidNum: skids.skidNum })
      .from(skids)
      .orderBy(asc(skids.skidNum)),
    db
      .select({ dispNo: dispensers.dispNo, currentKg: dispensers.currentKg })
      .from(dispensers)
      .orderBy(asc(dispensers.dispNo)),
  ]);

  return { skids: skidRows, dispensers: dispenserRows };
}

export async function listLogisticsOptions(): Promise<LogisticsOptions> {
  const [driverRows, truckRows, motormateRows] = await Promise.all([
    db
      .select({ id: drivers.id, name: drivers.name })
      .from(drivers)
      .orderBy(asc(drivers.name)),
    db
      .select({
        id: trucks.id,
        name: trucks.truckNum,
        truckNum: trucks.truckNum,
      })
      .from(trucks)
      .where(ne(trucks.operationalState, 'maintenance'))
      .orderBy(asc(trucks.truckNum)),
    db
      .select({ id: motormates.id, name: motormates.name })
      .from(motormates)
      .orderBy(asc(motormates.name)),
  ]);

  return {
    drivers: driverRows,
    trucks: truckRows,
    motormates: motormateRows,
  };
}

export async function listLogisticsWaybills(
  input: {
    search?: string;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<{
  waybills: LogisticsWaybillSummary[];
  total: number;
  page: number;
  pageCount: number;
}> {
  const search = input.search?.trim() ?? '';
  const page = input.page ?? 1;
  const pageSize = input.pageSize ?? 5;
  const searchPattern = search ? `%${search}%` : null;
  const condition = and(
    inArray(waybills.status, ['operations', 'logistics']),
    searchPattern
      ? or(
          ilike(waybills.waybillNumber, searchPattern),
          ilike(skids.skidNum, searchPattern),
          ilike(dispensers.dispNo, searchPattern),
        )
      : undefined,
  );
  const [rows, totals] = await Promise.all([
    db
      .select({
        waybill: waybills,
        filling: skidFillings,
        skid: skids,
        dispenser: dispensers,
        assignment: waybillAssignments,
        driver: drivers,
        truck: trucks,
        motormate: motormates,
      })
      .from(waybills)
      .innerJoin(skidFillings, eq(waybills.skidFillingId, skidFillings.id))
      .innerJoin(skids, eq(skidFillings.skidId, skids.id))
      .innerJoin(dispensers, eq(skidFillings.dispenserId, dispensers.id))
      .leftJoin(
        waybillAssignments,
        and(
          eq(waybillAssignments.waybillId, waybills.id),
          isNull(waybillAssignments.endedAt),
        ),
      )
      .leftJoin(drivers, eq(waybillAssignments.driverId, drivers.id))
      .leftJoin(trucks, eq(waybillAssignments.truckId, trucks.id))
      .leftJoin(motormates, eq(waybillAssignments.motormateId, motormates.id))
      .where(condition)
      .orderBy(asc(waybills.createdAt), asc(waybills.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ value: count() })
      .from(waybills)
      .innerJoin(skidFillings, eq(waybills.skidFillingId, skidFillings.id))
      .innerJoin(skids, eq(skidFillings.skidId, skids.id))
      .innerJoin(dispensers, eq(skidFillings.dispenserId, dispensers.id))
      .where(condition),
  ]);
  const total = Number(totals[0]?.value ?? 0);

  const mapped = rows.map(
    ({
      waybill,
      filling,
      skid,
      dispenser,
      assignment,
      driver,
      truck,
      motormate,
    }) => {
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
        status: waybill.status as 'operations' | 'logistics',
        assignment:
          assignment && driver && truck && motormate
            ? {
                driverName: driver.name,
                truckNumber: truck.truckNum,
                motormateName: motormate.name,
              }
            : null,
      };
    },
  );
  return {
    waybills: mapped,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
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
