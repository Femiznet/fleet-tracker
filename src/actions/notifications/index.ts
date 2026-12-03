'use server';

import { and, count, desc, eq, isNull } from 'drizzle-orm';
import {
  actionError,
  failedAction,
  invalidActionInput,
  type ActionResult,
} from '@/actions/action-result';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import { db } from '@fleet/database';
import {
  arrivalNotificationDismissals,
  arrivalNotifications,
  customers,
  dispatchCreatedNotificationDismissals,
  dispatchCreatedNotifications,
  movements,
  skids,
  trucks,
} from '@fleet/database/schema';
import { z } from 'zod';

const notificationIdSchema = z.string().uuid();
const NOTIFICATION_LIMIT = 30;

export type ArrivalNotificationItem = {
  id: string;
  movementId: string;
  direction: 'inbound' | 'outbound';
  truckNum: string;
  destination: string;
  trackingMode: 'live' | 'manual';
  arrivedAt: string;
};

export type DispatchCreatedNotificationItem = {
  id: string;
  movementId: string;
  customerName: string;
  truckNum: string;
  skidNum: string | null;
  createdAt: string;
};

export async function listArrivalNotificationsAction(): Promise<
  ActionResult<{
    notifications: ArrivalNotificationItem[];
    unreadCount: number;
  }>
> {
  try {
    const user = await requireAuthenticatedUser();
    const dismissalJoin = and(
      eq(arrivalNotificationDismissals.notificationId, arrivalNotifications.id),
      eq(arrivalNotificationDismissals.userId, user.id),
    );
    const [countResult, rows] = await Promise.all([
      db
        .select({ unreadCount: count() })
        .from(arrivalNotifications)
        .leftJoin(arrivalNotificationDismissals, dismissalJoin)
        .where(isNull(arrivalNotificationDismissals.notificationId)),
      db
        .select({
          id: arrivalNotifications.id,
          movementId: arrivalNotifications.movementId,
          direction: arrivalNotifications.direction,
          truckNum: arrivalNotifications.truckNum,
          destination: arrivalNotifications.destination,
          trackingMode: arrivalNotifications.trackingMode,
          arrivedAt: arrivalNotifications.arrivedAt,
        })
        .from(arrivalNotifications)
        .leftJoin(arrivalNotificationDismissals, dismissalJoin)
        .where(isNull(arrivalNotificationDismissals.notificationId))
        .orderBy(
          desc(arrivalNotifications.createdAt),
          desc(arrivalNotifications.id),
        )
        .limit(NOTIFICATION_LIMIT),
    ]);

    return {
      success: true,
      data: {
        unreadCount: countResult[0]?.unreadCount ?? 0,
        notifications: rows.map((row) => ({
          ...row,
          arrivedAt: row.arrivedAt.toISOString(),
        })),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load arrival notifications'),
    };
  }
}

export async function dismissArrivalNotificationAction(
  notificationId: unknown,
): Promise<ActionResult<{ dismissed: true }>> {
  const parsed = notificationIdSchema.safeParse(notificationId);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid notification ID');
  }

  try {
    const user = await requireAuthenticatedUser();
    const [notification] = await db
      .select({ id: arrivalNotifications.id })
      .from(arrivalNotifications)
      .where(eq(arrivalNotifications.id, parsed.data))
      .limit(1);

    if (!notification) {
      return failedAction('Arrival notification not found', 404, {
        code: 'NOTIFICATION_NOT_FOUND',
      });
    }

    await db
      .insert(arrivalNotificationDismissals)
      .values({
        userId: user.id,
        notificationId: notification.id,
      })
      .onConflictDoNothing();

    return { success: true, data: { dismissed: true } };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to clear arrival notification'),
    };
  }
}

export async function dismissAllArrivalNotificationsAction(): Promise<
  ActionResult<{ dismissedCount: number }>
> {
  try {
    const user = await requireAuthenticatedUser();
    const dismissalJoin = and(
      eq(arrivalNotificationDismissals.notificationId, arrivalNotifications.id),
      eq(arrivalNotificationDismissals.userId, user.id),
    );
    const notifications = await db
      .select({ id: arrivalNotifications.id })
      .from(arrivalNotifications)
      .leftJoin(arrivalNotificationDismissals, dismissalJoin)
      .where(isNull(arrivalNotificationDismissals.notificationId))
      .limit(1000);

    if (notifications.length > 0) {
      await db
        .insert(arrivalNotificationDismissals)
        .values(
          notifications.map((notification) => ({
            userId: user.id,
            notificationId: notification.id,
          })),
        )
        .onConflictDoNothing();
    }

    return {
      success: true,
      data: { dismissedCount: notifications.length },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to clear arrival notifications'),
    };
  }
}

export async function listDispatchCreatedNotificationsAction(): Promise<
  ActionResult<{
    notifications: DispatchCreatedNotificationItem[];
    unreadCount: number;
  }>
> {
  try {
    const user = await requireAuthenticatedUser();
    const dismissalJoin = and(
      eq(
        dispatchCreatedNotificationDismissals.notificationId,
        dispatchCreatedNotifications.id,
      ),
      eq(dispatchCreatedNotificationDismissals.userId, user.id),
    );
    const [countResult, rows] = await Promise.all([
      db
        .select({ unreadCount: count() })
        .from(dispatchCreatedNotifications)
        .leftJoin(dispatchCreatedNotificationDismissals, dismissalJoin)
        .where(isNull(dispatchCreatedNotificationDismissals.notificationId)),
      db
        .select({
          id: dispatchCreatedNotifications.id,
          movementId: movements.id,
          customerName: customers.name,
          truckNum: trucks.truckNum,
          skidNum: skids.skidNum,
          createdAt: dispatchCreatedNotifications.createdAt,
        })
        .from(dispatchCreatedNotifications)
        .innerJoin(
          movements,
          eq(dispatchCreatedNotifications.movementId, movements.id),
        )
        .innerJoin(customers, eq(movements.customerId, customers.id))
        .innerJoin(trucks, eq(movements.truckId, trucks.id))
        .leftJoin(skids, eq(movements.skidIdOut, skids.id))
        .leftJoin(dispatchCreatedNotificationDismissals, dismissalJoin)
        .where(isNull(dispatchCreatedNotificationDismissals.notificationId))
        .orderBy(
          desc(dispatchCreatedNotifications.createdAt),
          desc(dispatchCreatedNotifications.id),
        )
        .limit(NOTIFICATION_LIMIT),
    ]);

    return {
      success: true,
      data: {
        unreadCount: countResult[0]?.unreadCount ?? 0,
        notifications: rows.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
        })),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load dispatch notifications'),
    };
  }
}

export async function dismissDispatchCreatedNotificationAction(
  notificationId: unknown,
): Promise<ActionResult<{ dismissed: true }>> {
  const parsed = notificationIdSchema.safeParse(notificationId);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid notification ID');
  }

  try {
    const user = await requireAuthenticatedUser();
    const [notification] = await db
      .select({ id: dispatchCreatedNotifications.id })
      .from(dispatchCreatedNotifications)
      .where(eq(dispatchCreatedNotifications.id, parsed.data))
      .limit(1);

    if (!notification) {
      return failedAction('Dispatch notification not found', 404, {
        code: 'NOTIFICATION_NOT_FOUND',
      });
    }

    await db
      .insert(dispatchCreatedNotificationDismissals)
      .values({
        userId: user.id,
        notificationId: notification.id,
      })
      .onConflictDoNothing();

    return { success: true, data: { dismissed: true } };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to clear dispatch notification'),
    };
  }
}

export async function dismissAllDispatchCreatedNotificationsAction(): Promise<
  ActionResult<{ dismissedCount: number }>
> {
  try {
    const user = await requireAuthenticatedUser();
    const dismissalJoin = and(
      eq(
        dispatchCreatedNotificationDismissals.notificationId,
        dispatchCreatedNotifications.id,
      ),
      eq(dispatchCreatedNotificationDismissals.userId, user.id),
    );
    const notifications = await db
      .select({ id: dispatchCreatedNotifications.id })
      .from(dispatchCreatedNotifications)
      .leftJoin(dispatchCreatedNotificationDismissals, dismissalJoin)
      .where(
        isNull(dispatchCreatedNotificationDismissals.notificationId),
      )
      .limit(1000);

    if (notifications.length > 0) {
      await db
        .insert(dispatchCreatedNotificationDismissals)
        .values(
          notifications.map((notification) => ({
            userId: user.id,
            notificationId: notification.id,
          })),
        )
        .onConflictDoNothing();
    }

    return {
      success: true,
      data: { dismissedCount: notifications.length },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to clear dispatch notifications'),
    };
  }
}
