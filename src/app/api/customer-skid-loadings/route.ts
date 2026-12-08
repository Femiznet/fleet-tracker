import {
  createCustomerSkidLoadingAction,
  listCustomerSkidLoadingsAction,
} from '@/actions/customer-skid-loadings';
import { failedAction } from '@/actions/action-result';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

export async function GET(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  const includeHistory =
    new URL(request.url).searchParams.get('includeHistory') ?? undefined;
  return actionResponse(await listCustomerSkidLoadingsAction(includeHistory));
}

export async function POST(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return actionResponse(
      failedAction('Request body must be valid JSON', 400, {
        code: 'INVALID_JSON',
      }),
    );
  }

  return actionResponse(await createCustomerSkidLoadingAction(body), 201);
}
