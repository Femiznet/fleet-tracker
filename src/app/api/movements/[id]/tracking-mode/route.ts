import { switchDispatchTrackingModeAction } from '@/actions/movements';
import { failedAction } from '@/actions/action-result';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(req: Request, context: RouteContext) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return actionResponse(
      failedAction('Invalid or empty JSON request body', 400, {
        code: 'INVALID_JSON',
      }),
    );
  }

  return actionResponse(await switchDispatchTrackingModeAction(id, body));
}
