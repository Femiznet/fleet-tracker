'use server';

import {
  actionError,
  failedAction,
  type ActionResult,
} from '@/actions/action-result';
import { requireAdminUser } from '@/lib/supabase/auth';
import {
  trucksFeatureAvailable,
  trucksFeatureUnavailableResponse,
} from '@/generated/trucks-feature';
import { listCronJobSettings, setCronJobEnabled } from '@/lib/cron/settings';
import { seedTrucksFromHclTracker } from '@/lib/cron/seed-trucks';
import type { CronJobName } from '@fleet/database/schema';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

export type CronJobSetting = {
  name: CronJobName;
  enabled: boolean;
  updatedAt: string;
  updatedBy: string | null;
};

const cronJobUpdateSchema = z
  .object({
    name: z.enum(['sync-locations', 'process-messages']),
    enabled: z.boolean(),
  })
  .strict();

export async function getCronJobSettingsAction(): Promise<
  ActionResult<CronJobSetting[]>
> {
  try {
    await requireAdminUser();
    return { success: true, data: await listCronJobSettings() };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load cron job settings'),
    };
  }
}

export async function setCronJobEnabledAction(
  input: unknown,
): Promise<ActionResult<CronJobSetting>> {
  const parsed = cronJobUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return failedAction('Invalid cron job setting', 400, {
      code: 'VALIDATION_ERROR',
    });
  }

  try {
    const user = await requireAdminUser();
    return {
      success: true,
      data: await setCronJobEnabled(
        parsed.data.name,
        parsed.data.enabled,
        user.email ?? user.id,
      ),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to update cron job setting'),
    };
  }
}

export async function seedTrucksAction(): Promise<ActionResult<number>> {
  if (!trucksFeatureAvailable) {
    return failedAction(trucksFeatureUnavailableResponse.message, 503, {
      code: trucksFeatureUnavailableResponse.error,
    });
  }

  try {
    await requireAdminUser();
    const seededCount = await seedTrucksFromHclTracker();
    revalidatePath('/tracking');
    revalidatePath('/plant-status');
    revalidatePath('/movements/new');
    return { success: true, data: seededCount };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to seed trucks from HCL Tracker'),
    };
  }
}
