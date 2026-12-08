import { listMovementHistoryAction } from '@/actions/movements';
import { actionResponse } from '@/lib/api/action-response';

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const limit = searchParams.get('limit');
  const offset = searchParams.get('offset');
  const search = searchParams.get('search');
  const truckId = searchParams.get('truckId');
  const type = searchParams.get('type');
  const status = searchParams.get('status');
  const fromDate = searchParams.get('fromDate');
  const toDate = searchParams.get('toDate');

  return actionResponse(
    await listMovementHistoryAction({
      ...(limit === null ? {} : { limit: Number(limit) }),
      ...(offset === null ? {} : { offset: Number(offset) }),
      ...(search === null ? {} : { search }),
      ...(truckId === null ? {} : { truckId }),
      ...(type === null ? {} : { type }),
      ...(status === null ? {} : { status }),
      ...(fromDate === null ? {} : { fromDate }),
      ...(toDate === null ? {} : { toDate }),
    }),
  );
}
