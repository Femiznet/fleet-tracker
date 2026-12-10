import {
  listArrivalNotificationsAction,
  listDispatchCreatedNotificationsAction,
  markAllArrivalNotificationsReadAction,
  markAllDispatchCreatedNotificationsReadAction,
} from '@/actions/notifications';
import { actionResponse } from '@/lib/api/action-response';

export async function GET() {
  const [arrivals, dispatches] = await Promise.all([
    listArrivalNotificationsAction(),
    listDispatchCreatedNotificationsAction(),
  ]);

  if (!arrivals.success) return actionResponse(arrivals);
  if (!dispatches.success) return actionResponse(dispatches);

  return actionResponse({
    success: true,
    data: {
      arrivals: arrivals.data,
      dispatches: dispatches.data,
    },
  });
}

export async function POST() {
  const [arrivals, dispatches] = await Promise.all([
    markAllArrivalNotificationsReadAction(),
    markAllDispatchCreatedNotificationsReadAction(),
  ]);

  if (!arrivals.success) return actionResponse(arrivals);
  if (!dispatches.success) return actionResponse(dispatches);

  return actionResponse({
    success: true,
    data: {
      arrivalsRead: arrivals.data.readCount,
      dispatchesRead: dispatches.data.readCount,
    },
  });
}
