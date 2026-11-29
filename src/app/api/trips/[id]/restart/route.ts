import { restartTripAction } from '@/actions/movements';
import { actionResponse } from '@/lib/action-response';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(_req: Request, context: RouteContext) {
  const { id } = await context.params;
  return actionResponse(await restartTripAction(id));
}
