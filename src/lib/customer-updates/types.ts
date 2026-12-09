import type { CustomerUpdateMessage } from '@fleet/database/schema';

export type CustomerUpdateHistoryItem = {
  processedId: string;
  messageId: string;
  text: string;
  status: 'ok' | 'needs_review' | 'failed';
  warnings: string[];
  reviewStatus: 'pending' | 'approved' | 'rejected';
  receivedAt: string | null;
  processedAt: string | null;
  data: CustomerUpdateMessage | null;
};

export type CustomerUpdateSummary = {
  customerId: string;
  customerName: string;
  location: string | null;
  latest: CustomerUpdateHistoryItem | null;
  history: CustomerUpdateHistoryItem[];
  hasUnreadUpdate: boolean;
  pressure: number | null;
  flowRate: number | null;
  remainingHours: number | null;
};

export type CustomerUpdatesResult = {
  customers: CustomerUpdateSummary[];
  updateCount: number;
};
