'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { db } from '@fleet/database';
import { actionError, type ActionFailure } from '@/actions/action-result';
import {
  deleteAiConfiguration as deleteAiConfigurationService,
  swapAiConfigurationPriority as swapAiConfigurationPriorityService,
  testAiConfiguration as testAiConfigurationService,
  upsertAiConfiguration as upsertAiConfigurationService,
  validateDeleteAiConfigurationId,
  validateSwapAiConfigurationPriority,
  validateTestAiConfiguration,
  validateUpsertAiConfiguration,
} from '@fleet/ai';
import type {
  AiConfigurationDto,
  RequestFailure,
  RequestStage,
  ServiceResult,
  TestAiConfigurationResult,
  ValidationResult,
} from '@fleet/ai';
import { usesManagedAiEndpointEgress } from '@/lib/ai/endpoint-runtime';
import { requireAdminUser } from '@/lib/supabase/auth';

type AiActionStage = RequestStage | 'authorization';

export type AiActionFailure = ActionFailure & {
  operation: string;
  requestId: string;
  stage: AiActionStage;
};

export type AiActionResult<T> =
  { success: true; data: T } | { success: false; error: AiActionFailure };

type AiRequestFlow<TInput, TValidated, TAuth, TResult> = {
  operation: string;
  auth: () => Promise<TAuth>;
  validator: (
    data: TInput,
  ) => ValidationResult<TValidated> | Promise<ValidationResult<TValidated>>;
  data: TInput;
  service: (context: {
    auth: TAuth;
    data: TValidated;
  }) => Promise<ServiceResult<TResult>>;
};

function getActionStatus(failure: RequestFailure) {
  if (failure.stage === 'validation') return 400;

  switch (failure.code) {
    case 'API_KEY_REQUIRED':
    case 'AI_TEST_CONFIGURATION_INVALID':
      return 400;
    case 'AI_CONFIGURATION_NOT_FOUND':
      return 404;
    case 'AI_TEST_TIMEOUT':
      return 504;
    case 'AI_TEST_CONNECTION_FAILED':
    case 'AI_PROVIDER_REQUEST_FAILED':
      return 502;
    case 'AI_PROVIDER_RATE_LIMITED':
      return 429;
    default:
      return 500;
  }
}

function toActionFailure(failure: RequestFailure): AiActionFailure {
  const status = getActionStatus(failure);

  return {
    error: failure.message,
    status,
    code: failure.code,
    operation: failure.operation,
    requestId: failure.requestId,
    stage: failure.stage,
    ...(failure.details ? { details: failure.details } : {}),
  };
}

async function runAiRequest<TInput, TValidated, TAuth, TResult>({
  operation,
  auth,
  validator,
  data,
  service,
}: AiRequestFlow<TInput, TValidated, TAuth, TResult>): Promise<
  AiActionResult<TResult>
> {
  const requestId = randomUUID();
  let stage: AiActionStage = 'authorization';

  try {
    const authResult = await auth();

    stage = 'validation';
    const validation = await validator(data);
    if (!validation.success) {
      return { success: false, error: toActionFailure(validation.error) };
    }

    stage = 'service';
    const result = await service({
      auth: authResult,
      data: validation.data,
    });
    if (!result.success) {
      return { success: false, error: toActionFailure(result.error) };
    }

    return { success: true, data: result.data };
  } catch (error) {
    const failure = actionError(
      error,
      `Request failed during ${stage} (reference ${requestId})`,
    );

    return {
      success: false,
      error: { ...failure, operation, requestId, stage },
    };
  }
}

export async function upsertAiConfiguration(
  input: unknown,
): Promise<AiActionResult<AiConfigurationDto>> {
  const result = await runAiRequest({
    operation: 'ai.configuration.upsert',
    auth: requireAdminUser,
    validator: validateUpsertAiConfiguration,
    data: input,
    service: ({ data }) =>
      upsertAiConfigurationService({
        db,
        ...data,
      }),
  });

  if (result.success) {
    revalidatePath('/admin/ai');
  }

  return result;
}

export async function deleteAiConfiguration(
  input: unknown,
): Promise<AiActionResult<{ id: number }>> {
  const result = await runAiRequest({
    operation: 'ai.configuration.delete',
    auth: requireAdminUser,
    validator: validateDeleteAiConfigurationId,
    data: input,
    service: ({ data }) =>
      deleteAiConfigurationService({
        db,
        ...data,
      }),
  });

  if (result.success) {
    revalidatePath('/admin/ai');
  }

  return result;
}

export async function swapAiConfigurationPriority(
  id: unknown,
  direction: unknown,
): Promise<AiActionResult<AiConfigurationDto[]>> {
  const result = await runAiRequest({
    operation: 'ai.configuration.priority.swap',
    auth: requireAdminUser,
    validator: validateSwapAiConfigurationPriority,
    data: { id, direction },
    service: ({ data }) =>
      swapAiConfigurationPriorityService({
        db,
        ...data,
      }),
  });

  if (result.success) {
    revalidatePath('/admin/ai');
  }

  return result;
}

export async function testAiConfiguration(
  input: unknown,
): Promise<AiActionResult<TestAiConfigurationResult>> {
  return runAiRequest({
    operation: 'ai.configuration.test',
    auth: requireAdminUser,
    validator: validateTestAiConfiguration,
    data: input,
    service: ({ data }) =>
      testAiConfigurationService({
        db,
        manageRuntime: usesManagedAiEndpointEgress(),
        ...data,
      }),
  });
}
