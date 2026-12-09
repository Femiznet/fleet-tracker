import 'server-only';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, dbtx, type DbTransaction } from '@fleet/database';
import {
  waybillAssignments,
  waybillStageLogs,
  waybills,
  type Waybill,
} from '@fleet/database/schema';
import { assignWaybillResources } from './assignments';

const updateLogisticsDetailsSchema = z
  .object({
    waybill_id: z.string().uuid(),
    order_date: z.iso.date(),
    loading_station: z.string().trim().min(1).max(255),
    ship_to: z.string().trim().min(1).max(255),
    location: z.string().trim().min(1).max(255).nullable(),
    prepared_by_name: z.string().trim().min(1).max(255),
    driver_id: z.string().uuid(),
    truck_id: z.string().uuid(),
    motormate_id: z.string().uuid(),
  })
  .strict();

export type UpdateLogisticsDetailsInput = z.input<
  typeof updateLogisticsDetailsSchema
>;

export class LogisticsWorkflowError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'WAYBILL_NOT_FOUND'
      | 'WAYBILL_NOT_AT_LOGISTICS'
      | 'LOGISTICS_DATA_INCOMPLETE',
  ) {
    super(message);
    this.name = 'LogisticsWorkflowError';
  }
}

type ParsedUpdateLogisticsDetailsInput = z.output<
  typeof updateLogisticsDetailsSchema
>;

async function updateLogisticsDetailsInTransaction(
  input: ParsedUpdateLogisticsDetailsInput,
  tx: DbTransaction,
): Promise<Waybill> {
  const conn = dbtx(tx);
  const [existingWaybill] = await conn
    .select({
      id: waybills.id,
      status: waybills.status,
      operationsSnapshot: waybills.operationsSnapshot,
    })
    .from(waybills)
    .where(eq(waybills.id, input.waybill_id))
    .for('update');

  if (!existingWaybill) {
    throw new LogisticsWorkflowError('Waybill not found', 'WAYBILL_NOT_FOUND');
  }

  if (
    existingWaybill.status !== 'operations' &&
    existingWaybill.status !== 'logistics'
  ) {
    throw new LogisticsWorkflowError(
      'Waybill is not at Logistics',
      'WAYBILL_NOT_AT_LOGISTICS',
    );
  }

  const [waybill] = await conn
    .update(waybills)
    .set({
      orderDate: input.order_date,
      loadingStation: input.loading_station,
      shipTo: input.ship_to,
      location: input.location,
      preparedByName: input.prepared_by_name,
      operationsSnapshot:
        existingWaybill.operationsSnapshot
          ? {
              ...existingWaybill.operationsSnapshot,
              orderDate: input.order_date,
              loadingStation: input.loading_station,
              shipTo: input.ship_to,
              location: input.location,
              preparedByName: input.prepared_by_name,
            }
          : existingWaybill.operationsSnapshot,
      status: 'logistics',
    })
    .where(eq(waybills.id, input.waybill_id))
    .returning();

  if (!waybill) {
    throw new LogisticsWorkflowError('Waybill not found', 'WAYBILL_NOT_FOUND');
  }

  await assignWaybillResources(
    {
      waybill_id: waybill.id,
      driver_id: input.driver_id,
      truck_id: input.truck_id,
      motormate_id: input.motormate_id,
    },
    tx,
  );

  return waybill;
}

export async function updateLogisticsDetails(
  input: UpdateLogisticsDetailsInput,
  tx?: DbTransaction,
): Promise<Waybill> {
  const parsed = updateLogisticsDetailsSchema.parse(input);

  if (tx) {
    return updateLogisticsDetailsInTransaction(parsed, tx);
  }

  return db.transaction((transaction) =>
    updateLogisticsDetailsInTransaction(parsed, transaction),
  );
}

async function recordLogisticsToErpHandoffInTransaction(
  waybillId: string,
  tx: DbTransaction,
): Promise<Waybill> {
  const conn = dbtx(tx);
  const [existingWaybill] = await conn
    .select({
      id: waybills.id,
      status: waybills.status,
      orderDate: waybills.orderDate,
      loadingStation: waybills.loadingStation,
      shipTo: waybills.shipTo,
      location: waybills.location,
    })
    .from(waybills)
    .where(eq(waybills.id, waybillId))
    .for('update');

  if (!existingWaybill) {
    throw new LogisticsWorkflowError('Waybill not found', 'WAYBILL_NOT_FOUND');
  }

  if (existingWaybill.status !== 'logistics') {
    throw new LogisticsWorkflowError(
      'Waybill is not at Logistics',
      'WAYBILL_NOT_AT_LOGISTICS',
    );
  }

  const [activeAssignment] = await conn
    .select({ id: waybillAssignments.id })
    .from(waybillAssignments)
    .where(
      and(
        eq(waybillAssignments.waybillId, existingWaybill.id),
        isNull(waybillAssignments.endedAt),
      ),
    )
    .limit(1);

  if (
    !existingWaybill.orderDate ||
    !existingWaybill.loadingStation?.trim() ||
    !existingWaybill.shipTo?.trim() ||
    !activeAssignment
  ) {
    throw new LogisticsWorkflowError(
      'Logistics details must be complete before handoff',
      'LOGISTICS_DATA_INCOMPLETE',
    );
  }

  const [waybill] = await conn
    .update(waybills)
    .set({ status: 'erp' })
    .where(eq(waybills.id, waybillId))
    .returning();

  if (!waybill) {
    throw new LogisticsWorkflowError('Waybill not found', 'WAYBILL_NOT_FOUND');
  }

  await conn.insert(waybillStageLogs).values({
    waybillId: waybill.id,
    stage: 'LOGISTICS_TO_ERP',
    departmentStage: 'Logistics',
    stageDate: sql`statement_timestamp()::date`,
    stageTime: sql`statement_timestamp()::time`,
  });

  return waybill;
}

export async function recordLogisticsToErpHandoff(
  waybillId: string,
  tx?: DbTransaction,
): Promise<Waybill> {
  const parsedId = z.string().uuid().parse(waybillId);

  if (tx) {
    return recordLogisticsToErpHandoffInTransaction(parsedId, tx);
  }

  return db.transaction((transaction) =>
    recordLogisticsToErpHandoffInTransaction(parsedId, transaction),
  );
}

export async function updateLogisticsAndHandoff(
  input: UpdateLogisticsDetailsInput,
): Promise<Waybill> {
  const parsed = updateLogisticsDetailsSchema.parse(input);

  return db.transaction(async (tx) => {
    const waybill = await updateLogisticsDetails(parsed, tx);
    return recordLogisticsToErpHandoff(waybill.id, tx);
  });
}
