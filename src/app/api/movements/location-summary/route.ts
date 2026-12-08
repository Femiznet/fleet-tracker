import { getMovementLocationDashboardAction } from '@/actions/movements/location-summary';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

export async function GET(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;

  const searchParams = new URL(request.url).searchParams;
  return actionResponse(
    await getMovementLocationDashboardAction({
      searchTerm: searchParams.get('searchTerm') ?? '',
      assetType: searchParams.get('assetType') ?? 'all',
      category: searchParams.get('category') ?? 'all',
      locationName: searchParams.get('locationName') ?? '',
    }),
  );
}
