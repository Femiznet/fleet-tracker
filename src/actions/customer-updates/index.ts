'use server';

import { and, asc, count, desc, eq, sql, type SQL } from 'drizzle-orm';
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
  CustomerUpdateHistoryResult,
  CustomerUpdateSummary,
  CustomerUpdatesResult,
} from '@/lib/customer-updates/types';

const customerUpdateHistoryQuerySchema = z
  .object({
    customerId: z.string().uuid(),
    limit: z.number().int().min(1).max(50).default(20),
    offset: z.number().int().min(0).max(1_000_000).default(0),
    order: z.enum(['newest', 'oldest']).default('newest'),
    date: z.iso.date().optional(),
    time: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
    timeZone: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat('en-US', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, 'Invalid time zone'),
  })
  .strict();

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

  const estimates = readings.map(
    (prms) =>
      (((prms.pressure as number) - 25) * 28) / (prms.flowrate as number),
  );
  const remainingHoursValue =
    estimates
      .map((estimate) => (Number.isFinite(estimate) ? estimate : null))
      .filter((estimate): estimate is number => estimate !== null)
      .sort((a, b) => a - b)[0] ?? null;

  const pressures = readings.map((prms) => prms.pressure as number);
  const flowRates = readings.map((prms) => prms.flowrate as number);
  const pressure = Math.min(...pressures);
  const flowRate =
    flowRates.length === 1
      ? flowRates[0]
      : flowRates.reduce((sum, value) => sum + value, 0);

  return {
    pressure,
    flowRate,
    remainingHours:
      remainingHoursValue === null ? null : Math.max(0, remainingHoursValue),
  };
}

export async function listCustomerUpdatesAction(): Promise<
  ActionResult<CustomerUpdatesResult>
> {
  try {
    await requireAuthenticatedUser();

    const [allCustomers, latestRows, countRows] = await Promise.all([
      db
        .select({
          customerId: customers.id,
          customerName: customers.name,
          location: customers.location,
        })
        .from(customers)
        .where(eq(customers.isActive, true))
        .orderBy(customers.name),
      db
        .selectDistinctOn([processedMessages.customerId], {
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
        .orderBy(
          processedMessages.customerId,
          desc(messages.createdAt),
          desc(processedMessages.processedAt),
          desc(processedMessages.id),
        ),
      db
        .select({
          customerId: processedMessages.customerId,
          historyCount: count(),
          unreadCount: sql<number>`count(*) FILTER (
            WHERE ${processedMessages.reviewStatus} = 'pending'
          )::int`,
        })
        .from(processedMessages)
        .innerJoin(messages, eq(processedMessages.messageId, messages.id))
        .where(eq(messages.type, 'update'))
        .groupBy(processedMessages.customerId),
    ]);

    const countsByCustomer = new Map(
      countRows.map((row) => [row.customerId, row]),
    );
    const latestByCustomer = new Map(
      latestRows.map((row) => [row.customerId, row]),
    );

    const customerUpdates: CustomerUpdateSummary[] = allCustomers.map(
      (customer) => {
        const row = latestByCustomer.get(customer.customerId);
        const counts = countsByCustomer.get(customer.customerId);
        const latest: CustomerUpdateHistoryItem | null = row
          ? {
              processedId: row.processedId,
              messageId: row.messageId,
              text: row.text,
              status: row.status,
              warnings: row.warnings ?? [],
              reviewStatus: row.reviewStatus,
              receivedAt: row.receivedAt?.toISOString() ?? null,
              processedAt: row.processedAt?.toISOString() ?? null,
              data:
                row.data && 'PRMS' in row.data
                  ? (row.data as CustomerUpdateMessage)
                  : null,
            }
          : null;
        const metrics = remainingHours(latest?.data ?? null);

        return {
          ...customer,
          latest,
          historyCount: counts?.historyCount ?? 0,
          hasUnreadUpdate: (counts?.unreadCount ?? 0) > 0,
          ...metrics,
        };
      },
    );

    customerUpdates.sort((a, b) => {
      const aTime = a.latest?.receivedAt ?? '';
      const bTime = b.latest?.receivedAt ?? '';
      return (
        bTime.localeCompare(aTime) ||
        a.customerName.localeCompare(b.customerName)
      );
    });

    return {
      success: true,
      data: {
        customers: customerUpdates,
        updateCount: countRows.reduce(
          (total, row) => total + row.historyCount,
          0,
        ),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load customer updates'),
    };
  }
}

export async function listCustomerUpdateHistoryAction(
  input: unknown,
): Promise<ActionResult<CustomerUpdateHistoryResult>> {
  const parsed = customerUpdateHistoryQuerySchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(
      parsed.error,
      'Invalid customer update history query',
    );
  }

  try {
    await requireAuthenticatedUser();
    const { customerId, limit, offset, order, date, time, timeZone } =
      parsed.data;
    const conditions: SQL[] = [
      eq(processedMessages.customerId, customerId),
      eq(messages.type, 'update'),
    ];
    const localReceivedAt = sql`(${messages.createdAt} AT TIME ZONE ${timeZone})`;
    if (date) {
      conditions.push(sql`${localReceivedAt}::date = ${date}::date`);
    }
    if (time) {
      conditions.push(
        sql`TO_CHAR(${localReceivedAt}, 'HH24:MI') LIKE ${`${time}%`}`,
      );
    }
    const condition = and(...conditions);
    const [countRows, rows] = await Promise.all([
      db
        .select({ totalCount: count() })
        .from(processedMessages)
        .innerJoin(messages, eq(processedMessages.messageId, messages.id))
        .where(condition),
      db
        .select({
          processedId: processedMessages.id,
          status: processedMessages.status,
          warnings: processedMessages.warnings,
          reviewStatus: processedMessages.reviewStatus,
          receivedAt: messages.createdAt,
        })
        .from(processedMessages)
        .innerJoin(messages, eq(processedMessages.messageId, messages.id))
        .where(condition)
        .orderBy(
          ...(order === 'newest'
            ? [
                desc(messages.createdAt),
                desc(processedMessages.processedAt),
                desc(processedMessages.id),
              ]
            : [
                asc(messages.createdAt),
                asc(processedMessages.processedAt),
                asc(processedMessages.id),
              ]),
        )
        .limit(limit)
        .offset(offset),
    ]);
    const totalCount = countRows[0]?.totalCount ?? 0;
    const nextOffset = offset + rows.length;

    return {
      success: true,
      data: {
        items: rows.map((row) => ({
          processedId: row.processedId,
          status: row.status,
          warnings: row.warnings ?? [],
          reviewStatus: row.reviewStatus,
          receivedAt: row.receivedAt?.toISOString() ?? null,
        })),
        totalCount,
        nextOffset: nextOffset < totalCount ? nextOffset : null,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load customer update history'),
    };
  }
}

const viewedSchema = z.object({ customerId: z.string().uuid() }).strict();

export async function markCustomerUpdatesViewedAction(
  input: unknown,
): Promise<ActionResult<{ customerId: string }>> {
  const parsed = viewedSchema.safeParse(input);
  if (!parsed.success)
    return invalidActionInput(parsed.error, 'Invalid customer');

  try {
    await requireAuthenticatedUser();
    await db
      .update(processedMessages)
      .set({ reviewStatus: 'approved', reviewedAt: new Date() })
      .where(
        and(
          eq(processedMessages.customerId, parsed.data.customerId),
          eq(processedMessages.reviewStatus, 'pending'),
        ),
      );

    revalidatePath('/customer-updates');
    revalidatePath('/messages');
    return { success: true, data: { customerId: parsed.data.customerId } };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to mark customer updates viewed'),
    };
  }
}
