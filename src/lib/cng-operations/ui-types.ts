export type OperationsOptions = {
  skids: { skidNum: string }[];
  dispensers: { dispNo: string; currentKg: string }[];
};

export type OperationsReceipt = {
  fillingId: string;
  waybillId: string;
  waybillNumber: string | null;
  orderDate: string | null;
  loadingStation: string | null;
  shipTo: string | null;
  location: string | null;
  preparedByName: string | null;
  timeCredited: string | null;
  temperatureC: string | null;
  remark: string | null;
  skidNumber: string;
  dispenserNumber: string;
  residualPressure: string;
  dischargePressure: string;
  startTime: string | null;
  stopTime: string | null;
  initialKg: string;
  finalKg: string | null;
  netKg: string | null;
  scmFilled: string | null;
};

export type OperationsActionResult =
  | { success: true; data: OperationsReceipt }
  | { success: false; error: { error: string } };