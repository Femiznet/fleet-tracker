import {
  getPlantStatusAction,
  updatePlantStatusAction,
} from '@/actions/plant-status';
import { failedAction } from '@/actions/action-result';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

/**
 * GET /api/plant-status
 * Loads everything the officer needs to render the hourly Plant Status form.
 */
export async function GET(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  const date = new URL(request.url).searchParams.get('date') ?? undefined;
  return actionResponse(await getPlantStatusAction(date));
}

/**
 * POST /api/plant-status
 * Updates the current plant status and returns the live WhatsApp text.
 */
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

  return actionResponse(await updatePlantStatusAction(body));
}
