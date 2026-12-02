'use server';

import {
  actionError,
  type ActionResult,
  unavailableAction,
} from '@/actions/action-result';
import {
  listDispatchMessagesForReview,
  messagesFeatureAvailable,
} from '@/generated/messages-feature';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';

export async function listDispatchMessagesForReviewAction(): Promise<
  ActionResult<Awaited<ReturnType<typeof listDispatchMessagesForReview>>>
> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  try {
    await requireAuthenticatedUser();
    return {
      success: true,
      data: await listDispatchMessagesForReview(),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load dispatch messages'),
    };
  }
}
