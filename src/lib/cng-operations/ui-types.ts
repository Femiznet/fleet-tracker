import type { OperationsWaybillSnapshot } from '@fleet/database/schema';

export type OperationsOptions = {
  skids: { skidNum: string }[];
  dispensers: { dispNo: string; currentKg: string }[];
};

export type OperationsReceipt = OperationsWaybillSnapshot & {
  fillingId: string;
  waybillId: string;
  driverName?: string | null;
  truckNumber?: string | null;
  motormateName?: string | null;
};

export type OperationsActionResult =
  | { success: true; data: OperationsReceipt }
  | { success: false; error: { error: string } };

export type LogisticsOption = { id: string; name: string };

export type LogisticsOptions = {
  drivers: LogisticsOption[];
  trucks: (LogisticsOption & { truckNum: string })[];
  motormates: LogisticsOption[];
};

export type LogisticsWaybillSummary = OperationsReceipt & {
  status: 'operations' | 'logistics';
  assignment: {
    driverName: string;
    truckNumber: string;
    motormateName: string;
  } | null;
};

export type LogisticsActionResult =
  | { success: true; data: { waybillId: string; snapshot: OperationsReceipt } }
  | { success: false; error: { error: string } };

export type LogisticsPageDataResult =
  | {
      success: true;
      data: {
        options: LogisticsOptions;
        waybills: LogisticsWaybillSummary[];
      };
    }
  | { success: false; error: { error: string } };

export type LogisticsOptionsResult =
  | { success: true; data: LogisticsOptions }
  | { success: false; error: { error: string } };

export type LogisticsWaybillsResult =
  | {
      success: true;
      data: {
        waybills: LogisticsWaybillSummary[];
        total: number;
        page: number;
        pageCount: number;
      };
    }
  | { success: false; error: { error: string } };
