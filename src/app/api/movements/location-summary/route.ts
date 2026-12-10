import {
  getMovementLocationDashboardAction,
  getMovementLocationResultsAction,
  getMovementLocationSummaryAction,
} from '@/actions/movements/location-summary';
import { actionResponse } from '@/lib/api/action-response';
import { authenticatedApiError } from '@/lib/supabase/auth';

export async function GET(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;

  const searchParams = new URL(request.url).searchParams;
  const view = searchParams.get('view');
  if (view === 'summary') {
    return actionResponse(await getMovementLocationSummaryAction());
  }
  if (view === 'results') {
    const pageValue = Number(searchParams.get('page') ?? '1');
    const pageSizeValue = Number(searchParams.get('pageSize') ?? '10');
    return actionResponse(
      await getMovementLocationResultsAction({
        searchTerm: searchParams.get('searchTerm') ?? '',
        assetType: searchParams.get('assetType') ?? 'all',
        category: searchParams.get('category') ?? 'all',
        locationName: searchParams.get('locationName') ?? '',
        page: pageValue,
        pageSize: pageSizeValue,
      }),
    );
  }

  return actionResponse(
    await getMovementLocationDashboardAction({
      searchTerm: searchParams.get('searchTerm') ?? '',
      assetType: searchParams.get('assetType') ?? 'all',
      category: searchParams.get('category') ?? 'all',
      locationName: searchParams.get('locationName') ?? '',
    }),
  );
}
