import 'server-only';

import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@fleet/database';
import {
  dispensers,
  skidFillings,
  skids,
  waybillStageLogs,
  waybills,
  type Dispenser,
  type Skid,
  type SkidFilling,
  type Waybill,
  type WaybillStageLog,
} from '@fleet/database/schema';

const uuidSchema = z.string().uuid();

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
