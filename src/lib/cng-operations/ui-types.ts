import type { OperationsWaybillSnapshot } from '@fleet/database/schema';

export type OperationsOptions = {
  skids: { skidNum: string }[];
  dispensers: { dispNo: string; currentKg: string }[];
};

export type OperationsReceipt = OperationsWaybillSnapshot & {
  fillingId: string;
  waybillId: string;
};

export type OperationsActionResult =
  | { success: true; data: OperationsReceipt }
  | { success: false; error: { error: string } };