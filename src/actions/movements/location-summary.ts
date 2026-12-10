'use server';

import {
  actionError,
  invalidActionInput,
  type ActionResult,
} from '@/actions/action-result';
import {
  getMovementLocationDashboard,
  getMovementLocationResults,
  getMovementLocationSummary,
  type MovementLocationDashboard,
  type MovementLocationFilters,
  type MovementLocationResultsPage,
} from '@fleet/movements';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

const locationSearchSchema = z.object({
  searchTerm: z.string().trim().max(100),
  assetType: z.enum(['all', 'truck', 'skid']),
  category: z.enum(['all', 'plant', 'customer', 'outside_plant']),
  locationName: z.string().trim().max(100),
}) satisfies z.ZodType<MovementLocationFilters>;
const locationResultsSchema = locationSearchSchema.extend({
  page: z.number().int().min(1).max(1_000_000),
  pageSize: z.number().int().min(1).max(100),
});

export async function getMovementLocationSummaryAction(): Promise<
  ActionResult<Pick<MovementLocationDashboard, 'summary' | 'locations'>>
> {
  try {
    await requireAuthenticatedUser();
    return { success: true, data: await getMovementLocationSummary() };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load fleet summary'),
    };
  }
}

export async function getMovementLocationResultsAction(
  input: unknown,
): Promise<ActionResult<MovementLocationResultsPage>> {
  const parsed = locationResultsSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid fleet location search');
  }

  try {
    await requireAuthenticatedUser();
    const { page, pageSize, ...filters } = parsed.data;
    return {
      success: true,
      data: await getMovementLocationResults(filters, page, pageSize),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch fleet locations'),
    };
  }
}

export async function getMovementLocationDashboardAction(
  input: unknown,
): Promise<ActionResult<MovementLocationDashboard>> {
  const parsed = locationSearchSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid fleet location search');
  }

  try {
    await requireAuthenticatedUser();
    return {
      success: true,
      data: await getMovementLocationDashboard(parsed.data),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch fleet locations'),
    };
  }
}
