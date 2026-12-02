export interface GreenApiSenderData {
  chatId: string;
  sender: string;
  senderName: string;
  senderContactName?: string;
  chatName?: string;
}

export interface PendingDispatchMessageEdit {
  text: string;
  metadata: GreenApiSenderData;
}

export type Skids = string | string[] | null;

export interface CustomerUpdateMessage {
  PRMS: {
    id: number;
    pressure: number | null;
    flowrate: number | null;
    totalflow: number | null;
    skidinuse: Skids;
  }[];
  outletpressure: number | null;
  standbyskid: Skids;
  emptyskid: Skids;
  availabletrucks: number | string[] | null;
  reportedAt: string | null;
}

export interface DispatchDetails {
  truckNumber: string | null;
  skidNumber: string | null;
  driverName: string | null;
  customerName: string | null;
  dateOut: string | null;
  timeOut: string | null;
  driverContact: string | null;
}

export interface DispatchCustomerCandidate {
  customerId: string;
  customerName: string;
  geofenceName: string;
}

export type DispatchCustomerResolution =
  | ({
      status: 'matched';
      matchType: 'exact' | 'prefix';
    } & DispatchCustomerCandidate)
  | { status: 'ambiguous'; candidates: DispatchCustomerCandidate[] }
  | { status: 'not_found' };

export interface ProcessedDispatchDetails extends DispatchDetails {
  customerResolution?: DispatchCustomerResolution;
}
