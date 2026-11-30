'use server';

import {
  actionError,
  invalidActionInput,
  type ActionResult,
} from '@/actions/action-result';
import {
  getMovementLocationDashboard,
  type MovementLocationDashboard,
  type MovementLocationFilters,
} from '@fleet/movements';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

const locationSearchSchema = z.object({
  searchTerm: z.string().trim().max(100),
  assetType: z.enum(['all', 'truck', 'skid']),
  category: z.enum(['all', 'plant', 'customer', 'outside_plant']),
  locationName: z.string().trim().max(100),
}) satisfies z.ZodType<MovementLocationFilters>;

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
