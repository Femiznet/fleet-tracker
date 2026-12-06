import {
  listArrivalNotificationsAction,
  listDispatchCreatedNotificationsAction,
} from '@/actions/notifications';
import { actionResponse } from '@/lib/action-response';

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
