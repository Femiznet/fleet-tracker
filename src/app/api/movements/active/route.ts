import { listActiveMovementsAction } from '@/actions/movements';
import { actionResponse } from '@/lib/api/action-response';

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const limit = searchParams.get('limit');
  const offset = searchParams.get('offset');
  const search = searchParams.get('search');
  const type = searchParams.get('type');
  const movementId = searchParams.get('movementId');
  const trackingMode = searchParams.get('trackingMode');
  const progressStatus = searchParams.get('progressStatus');

  return actionResponse(
    await listActiveMovementsAction({
      ...(limit === null ? {} : { limit: Number(limit) }),
      ...(offset === null ? {} : { offset: Number(offset) }),
      ...(search === null ? {} : { search }),
      ...(type === null ? {} : { type }),
      ...(movementId === null ? {} : { movementId }),
      ...(trackingMode === null ? {} : { trackingMode }),
      ...(progressStatus === null ? {} : { progressStatus }),
    }),
  );
}
