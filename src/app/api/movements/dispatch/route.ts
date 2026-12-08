import { createDispatchAction } from '@/actions/movements';
import { failedAction } from '@/actions/action-result';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

export async function POST(req: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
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

  return actionResponse(await createDispatchAction(body), 201);
}
