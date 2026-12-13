'use server';

import {
  actionError,
  type ActionResult,
  invalidActionInput,
  unavailableAction,
} from '@/actions/action-result';
import {
  approveDispatchMessage,
  type ApproveDispatchMessageInput,
  deleteAllDispatchMessages,
  deleteDispatchMessage,
  listDispatchMessagesForReview,
  messagesFeatureAvailable,
  rejectDispatchMessage,
  resolveDispatchMessageEdit,
} from '@/generated/messages-feature';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const approveDispatchMessageSchema = z
  .object({
    messageId: z.string().uuid(),
    truckId: z.string().uuid(),
    customerId: z.string().uuid(),
    skidIdOut: z.string().uuid(),
    trackingMode: z.enum(['live', 'manual']),
  })
  .strict();

const listDispatchMessagesForReviewSchema = z
  .object({
    query: z.string().trim().max(120).default(''),
    customerId: z.string().uuid().optional(),
    status: z
      .enum([
        'all',
        'needs_review',
        'pending_edit',
        'dispatched',
        'rejected',
        'failed',
      ])
      .default('all'),
    timeRange: z.enum(['all', '24h', '7d', '30d']).default('all'),
    page: z.number().int().min(1).max(100000).default(1),
  })
  .strict();

const rejectDispatchMessageSchema = z
  .object({
    messageId: z.string().uuid(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

const deleteDispatchMessageSchema = z
  .object({ messageId: z.string().uuid() })
  .strict();

const resolveDispatchMessageEditSchema = z.discriminatedUnion('decision', [
  z
    .object({
      messageId: z.string().uuid(),
      decision: z.literal('apply_destination'),
      customerId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      messageId: z.string().uuid(),
      decision: z.literal('reject'),
      reason: z.string().trim().min(1).max(500),
    })
    .strict(),
]);

export async function listDispatchMessagesForReviewAction(
  input: unknown = {},
): Promise<
  ActionResult<Awaited<ReturnType<typeof listDispatchMessagesForReview>>>
> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  const parsed = listDispatchMessagesForReviewSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid message review filters');
  }

  try {
    await requireAuthenticatedUser();
    return {
      success: true,
      data: await listDispatchMessagesForReview(parsed.data),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load dispatch messages'),
    };
  }
}

export async function approveDispatchMessageAction(
  input: unknown,
): Promise<ActionResult<{ movementId: string; alreadyApproved: boolean }>> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  const parsed = approveDispatchMessageSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid dispatch approval');
  }

  try {
    const user = await requireAuthenticatedUser();
    const data: Awaited<ReturnType<typeof approveDispatchMessage>> =
      await approveDispatchMessage(
        parsed.data satisfies ApproveDispatchMessageInput,
        user.id,
      );
    revalidatePath('/messages');
    revalidatePath('/plant-status');
    revalidatePath('/movements/new');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to approve dispatch message'),
    };
  }
}

export async function rejectDispatchMessageAction(
  input: unknown,
): Promise<ActionResult<{ alreadyRejected: boolean }>> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  const parsed = rejectDispatchMessageSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid dispatch rejection');
  }

  try {
    const user = await requireAuthenticatedUser();
    const data = await rejectDispatchMessage(
      parsed.data.messageId,
      parsed.data.reason,
      user.id,
    );
    revalidatePath('/messages');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to reject dispatch message'),
    };
  }
}

export async function deleteDispatchMessageAction(
  input: unknown,
): Promise<ActionResult<{ deleted: boolean }>> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  const parsed = deleteDispatchMessageSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid dispatch message ID');
  }

  try {
    await requireAuthenticatedUser();
    const data = await deleteDispatchMessage(parsed.data.messageId);
    revalidatePath('/messages');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to delete dispatch message'),
    };
  }
}

export async function deleteAllDispatchMessagesAction(): Promise<
  ActionResult<{ deletedCount: number }>
> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  try {
    await requireAuthenticatedUser();
    const data = await deleteAllDispatchMessages();
    revalidatePath('/messages');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to delete dispatch messages'),
    };
  }
}

export async function resolveDispatchMessageEditAction(input: unknown): Promise<
  ActionResult<{
    movementId: string;
    decision: 'accepted_destination_change' | 'rejected';
    destination: string | null;
  }>
> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  const parsed = resolveDispatchMessageEditSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid edited-message decision');
  }

  try {
    const user = await requireAuthenticatedUser();
    const data = await resolveDispatchMessageEdit(parsed.data, user.id);
    revalidatePath('/messages');
    revalidatePath('/movements');
    revalidatePath('/plant-status');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to resolve dispatch message edit'),
    };
  }
}
