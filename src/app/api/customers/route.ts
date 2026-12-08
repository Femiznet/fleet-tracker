import { createCustomerAction, listCustomersAction } from '@/actions/customers';
import { failedAction } from '@/actions/action-result';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

export async function GET() {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  return actionResponse(await listCustomersAction());
}

export async function POST(req: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return actionResponse(
      failedAction('Request body must be valid JSON', 400, {
        code: 'INVALID_JSON',
      }),
    );
  }

  return actionResponse(await createCustomerAction(body), 201);
}
