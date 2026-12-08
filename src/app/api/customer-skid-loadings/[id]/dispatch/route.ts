import { dispatchCustomerSkidLoadingAction } from '@/actions/customer-skid-loadings';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  const { id } = await context.params;
  return actionResponse(await dispatchCustomerSkidLoadingAction(id));
}
