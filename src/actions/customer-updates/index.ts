'use server';

import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@fleet/database';
import {
  customers,
  messages,
  processedMessages,
  type CustomerUpdateMessage,
} from '@fleet/database/schema';
import {
  actionError,
  invalidActionInput,
  type ActionResult,
} from '@/actions/action-result';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import { revalidatePath } from 'next/cache';
import type {
  CustomerUpdateHistoryItem,
  CustomerUpdateSummary,
  CustomerUpdatesResult,
} from '@/lib/customer-updates/types';

function remainingHours(data: CustomerUpdateMessage | null): {
  pressure: number | null;
  flowRate: number | null;
  remainingHours: number | null;
} {
  if (!data) return { pressure: null, flowRate: null, remainingHours: null };

  const readings = (data.PRMS ?? []).filter(
    (prms) =>
      typeof prms.pressure === 'number' &&
      typeof prms.flowrate === 'number' &&
      prms.flowrate > 0,
  );

  if (readings.length === 0) {
    return {
      pressure: data.outletpressure,
      flowRate: null,
      remainingHours: null,
    };
  }

  const estimates = readings.map((prms) =>
    ((prms.pressure as number) - 25) * 28 / (prms.flowrate as number),
  );
  const remainingHoursValue = estimates
    .map((estimate) => (Number.isFinite(estimate) ? estimate : null))
    .filter((estimate): estimate is number => estimate !== null)
    .sort((a, b) => a - b)[0] ?? null;

  const pressures = readings.map((prms) => prms.pressure as number);
  const flowRates = readings.map((prms) => prms.flowrate as number);
  const pressure = Math.min(...pressures);
  const flowRate = flowRates.length === 1
    ? flowRates[0]
    : flowRates.reduce((sum, value) => sum + value, 0);

  return {
    pressure,
    flowRate,
    remainingHours:
      remainingHoursValue === null
        ? null
        : Math.max(0, remainingHoursValue),
  };
}

export async function listCustomerUpdatesAction(): Promise<ActionResult<CustomerUpdatesResult>> {
  try {
    await requireAuthenticatedUser();

    const rows = await db
      .select({
        processedId: processedMessages.id,
        messageId: messages.id,
        customerId: customers.id,
        customerName: customers.name,
        location: customers.location,
        text: messages.text,
        status: processedMessages.status,
        warnings: processedMessages.warnings,
        reviewStatus: processedMessages.reviewStatus,
        receivedAt: messages.createdAt,
        processedAt: processedMessages.processedAt,
        data: processedMessages.data,
      })
      .from(processedMessages)
      .innerJoin(messages, eq(processedMessages.messageId, messages.id))
      .innerJoin(customers, eq(processedMessages.customerId, customers.id))
      .where(eq(messages.type, 'update'))
      .orderBy(desc(messages.createdAt), desc(processedMessages.processedAt));

    const grouped = new Map<string, CustomerUpdateSummary>();

    for (const row of rows) {
      const data = (row.data && 'PRMS' in row.data)
        ? (row.data as CustomerUpdateMessage)
        : null;
      const item: CustomerUpdateHistoryItem = {
        processedId: row.processedId,
        messageId: row.messageId,
        text: row.text,
        status: row.status,
        warnings: row.warnings ?? [],
        reviewStatus: row.reviewStatus,
        receivedAt: row.receivedAt?.toISOString() ?? null,
        processedAt: row.processedAt?.toISOString() ?? null,
        data,
      };

      const existing = grouped.get(row.customerId);
      if (!existing) {
        const metrics = remainingHours(data);
        grouped.set(row.customerId, {
          customerId: row.customerId,
          customerName: row.customerName,
          location: row.location,
          latest: item,
          history: [item],
          hasUnreadUpdate: row.reviewStatus === 'pending',
          ...metrics,
        });
      } else {
        existing.history.push(item);
        existing.hasUnreadUpdate = existing.hasUnreadUpdate || row.reviewStatus === 'pending';
      }
    }

    const allCustomers = await db
      .select({
        customerId: customers.id,
        customerName: customers.name,
        location: customers.location,
      })
      .from(customers)
      .where(eq(customers.isActive, true))
      .orderBy(customers.name);

    const customerUpdates: CustomerUpdateSummary[] = allCustomers.map((customer) =>
      grouped.get(customer.customerId) ?? {
        customerId: customer.customerId,
        customerName: customer.customerName,
        location: customer.location,
        latest: null,
        history: [],
        hasUnreadUpdate: false,
        pressure: null,
        flowRate: null,
        remainingHours: null,
      },
    );

    customerUpdates.sort((a, b) => {
      const aTime = a.latest?.receivedAt ?? '';
      const bTime = b.latest?.receivedAt ?? '';
      return bTime.localeCompare(aTime) || a.customerName.localeCompare(b.customerName);
    });

    return {
      success: true,
      data: {
        customers: customerUpdates,
        updateCount: rows.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load customer updates'),
    };
  }
}

const viewedSchema = z.object({ customerId: z.string().uuid() }).strict();

export async function markCustomerUpdatesViewedAction(input: unknown): Promise<ActionResult<{ customerId: string }>> {
  const parsed = viewedSchema.safeParse(input);
  if (!parsed.success) return invalidActionInput(parsed.error, 'Invalid customer');

  try {
    await requireAuthenticatedUser();
    await db
      .update(processedMessages)
      .set({ reviewStatus: 'approved', reviewedAt: new Date() })
      .where(and(eq(processedMessages.customerId, parsed.data.customerId), eq(processedMessages.reviewStatus, 'pending')));

    revalidatePath('/customer-updates');
    revalidatePath('/messages');
    return { success: true, data: { customerId: parsed.data.customerId } };
  } catch (error) {
    return { success: false, error: actionError(error, 'Failed to mark customer updates viewed') };
  }
}
