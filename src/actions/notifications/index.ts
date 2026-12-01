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
    const notifications = await db
      .select({ id: arrivalNotifications.id })
      .from(arrivalNotifications);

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
