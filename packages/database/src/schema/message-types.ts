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

export interface DispatchMessageEditDecision {
  decision: 'accepted_destination_change' | 'rejected';
  reviewedAt: string;
  reviewedBy: string;
  previousText: string;
  editedText: string;
  fromCustomerId: string | null;
  toCustomerId: string | null;
  reason: string | null;
}

export type Skids = string[];

export interface AvailableTrucks {
  count: number | null;
  plates: string[];
}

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
  availabletrucks: AvailableTrucks;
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
      matchType: 'exact' | 'prefix' | 'manual';
    } & DispatchCustomerCandidate)
  | { status: 'ambiguous'; candidates: DispatchCustomerCandidate[] }
  | { status: 'not_found' };

export interface ProcessedDispatchDetails extends DispatchDetails {
  customerResolution?: DispatchCustomerResolution;
}
