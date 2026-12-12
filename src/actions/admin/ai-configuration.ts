'use server';

import { eq } from 'drizzle-orm';
import {
  actionError,
  failedAction,
  invalidActionInput,
  unavailableAction,
  type ActionResult,
} from '@/actions/action-result';
import { requireAdminUser } from '@/lib/supabase/auth';
import { db } from '@fleet/database';
import { aiConfigurations } from '@fleet/database/schema';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { logActionFailure } from '@/lib/logging/action-error-logging';
import { decryptAiApiKey } from '@/lib/ai-configuration/ai-configuration-crypto';
import {
  deleteAiConfigurationRecord,
  listActiveAiUpdateProviderConfigurations,
  listAiConfigurationDtos,
  swapAiConfigurationPriorityRecord,
  upsertAiConfigurationRecord,
  type AiConfigurationDto,
} from '@/lib/ai-configuration/ai-configuration-store';
import { validateAiEndpoint } from '@/lib/ai-configuration/ai-configuration-endpoint';
import {
  messagesFeatureAvailable,
  parseUpdateWithAiPrimary,
  type AiUpdateParserResult,
} from '@/generated/messages-feature';
import type { AiPageActionResult } from '@fleet/ai/components';

function toAiPageActionResult<T>(
  result: ActionResult<T>,
): AiPageActionResult<T> {
  if (result.success) return result;

  return { success: false, error: result.error.error };
}

const configurationIdSchema = z.number().int().positive();
const apiKeySchema = z.string().trim().min(1).max(2048);
const endpointUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .url()
  .refine((value) => value.toLowerCase().startsWith('https://'), {
    message: 'Endpoint URL must use HTTPS',
  });

const upsertSchema = z
  .object({
    id: configurationIdSchema.optional(),
    provider: z.string().trim().min(1).max(100),
    model: z.string().trim().min(1).max(200),
    endpointUrl: endpointUrlSchema,
    apiKey: apiKeySchema.optional(),
    priority: z.number().int().min(1).optional(),
    active: z.boolean(),
  })
  .strict();

const testSchema = z.union([
  z
    .object({
      id: configurationIdSchema,
      endpointUrl: endpointUrlSchema.optional(),
      model: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      endpointUrl: endpointUrlSchema,
      model: z.string().trim().min(1).max(200),
      apiKey: apiKeySchema,
    })
    .strict(),
]);
const testUpdateParserSchema = z
  .string()
  .min(1)
  .max(12_000)
  .refine((value) => value.trim().length > 0, 'Message cannot be blank');

export async function getAiConfigurations(): Promise<
  ActionResult<AiConfigurationDto[]>
> {
  try {
    await requireAdminUser();
    return { success: true, data: await listAiConfigurationDtos() };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load AI configurations'),
    };
  }
}

export async function upsertAiConfiguration(
  input: unknown,
): Promise<ActionResult<AiConfigurationDto>> {
  const parsed = upsertSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid AI configuration');
  }
  if (!parsed.data.id && !parsed.data.apiKey) {
    return failedAction('Enter an API key for a new configuration', 400, {
      code: 'API_KEY_REQUIRED',
    });
  }

  try {
    await requireAdminUser();
    const configuration = await upsertAiConfigurationRecord(parsed.data);
    if (!configuration) {
      return failedAction('AI configuration not found', 404, {
        code: 'AI_CONFIGURATION_NOT_FOUND',
      });
    }

    revalidatePath('/admin/ai');
    return { success: true, data: configuration };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to save AI configuration'),
    };
  }
}

export async function deleteAiConfiguration(
  id: unknown,
): Promise<ActionResult<{ id: number }>> {
  const parsed = configurationIdSchema.safeParse(id);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid AI configuration ID');
  }

  try {
    await requireAdminUser();
    const deleted = await deleteAiConfigurationRecord(parsed.data);
    if (!deleted) {
      return failedAction('AI configuration not found', 404, {
        code: 'AI_CONFIGURATION_NOT_FOUND',
      });
    }

    revalidatePath('/admin/ai');
    return { success: true, data: deleted };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to delete AI configuration'),
    };
  }
}

export async function swapAiConfigurationPriority(
  id: unknown,
  direction: unknown,
): Promise<ActionResult<AiConfigurationDto[]>> {
  const parsedId = configurationIdSchema.safeParse(id);
  const parsedDirection = z.enum(['up', 'down']).safeParse(direction);
  if (!parsedId.success || !parsedDirection.success) {
    return failedAction('Invalid AI configuration priority change', 400, {
      code: 'VALIDATION_ERROR',
    });
  }

  try {
    await requireAdminUser();
    const configurations = await swapAiConfigurationPriorityRecord(
      parsedId.data,
      parsedDirection.data,
    );
    if (
      !configurations.some(
        ({ id: configurationId }) => configurationId === parsedId.data,
      )
    ) {
      return failedAction('AI configuration not found', 404, {
        code: 'AI_CONFIGURATION_NOT_FOUND',
      });
    }

    revalidatePath('/admin/ai');
    return { success: true, data: configurations };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to change AI configuration priority'),
    };
  }
}

export async function testAiConfiguration(
  input: unknown,
): Promise<ActionResult<{ ok: true; latencyMs: number }>> {
  const parsed = testSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid connection test input');
  }

  try {
    await requireAdminUser();

    let endpointUrl: string;
    let model: string;
    let apiKey: string;
    if ('id' in parsed.data) {
      const [configuration] = await db
        .select({
          endpointUrl: aiConfigurations.endpointUrl,
          model: aiConfigurations.model,
          encryptedApiKey: aiConfigurations.encryptedApiKey,
        })
        .from(aiConfigurations)
        .where(eq(aiConfigurations.id, parsed.data.id))
        .limit(1);
      if (!configuration) {
        return failedAction('AI configuration not found', 404, {
          code: 'AI_CONFIGURATION_NOT_FOUND',
        });
      }

      endpointUrl = parsed.data.endpointUrl ?? configuration.endpointUrl;
      model = parsed.data.model ?? configuration.model;
      apiKey = decryptAiApiKey(configuration.encryptedApiKey);
    } else {
      ({ endpointUrl, model, apiKey } = parsed.data);
    }

    const endpoint = await validateAiEndpoint(endpointUrl);
    const startedAt = performance.now();
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Reply with OK' }],
          max_tokens: 5,
          temperature: 0,
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');
      logActionFailure('AI configuration endpoint connection test', error);
      return failedAction(
        timedOut
          ? 'Connection test timed out'
          : 'Could not connect to the configured endpoint',
        502,
        { code: timedOut ? 'AI_TEST_TIMEOUT' : 'AI_TEST_CONNECTION_FAILED' },
      );
    }

    if (response.status === 429) {
      return failedAction('Provider rate limit reached (HTTP 429)', 429, {
        code: 'AI_PROVIDER_RATE_LIMITED',
      });
    }
    if (!response.ok) {
      return failedAction(
        response.status === 401 || response.status === 403
          ? 'Provider rejected the API key'
          : `Provider returned HTTP ${response.status}`,
        response.status,
        { code: 'AI_PROVIDER_REQUEST_FAILED' },
      );
    }

    return {
      success: true,
      data: {
        ok: true,
        latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      },
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('Endpoint ') ||
        error.message === 'AI_CONFIG_ENCRYPTION_KEY must be configured' ||
        error.message === 'AI_CONFIG_ENCRYPTION_KEY must be at least 32 bytes')
    ) {
      return failedAction(error.message, 400, {
        code: 'AI_TEST_CONFIGURATION_INVALID',
      });
    }

    return {
      success: false,
      error: actionError(error, 'Connection test failed'),
    };
  }
}

export async function testUpdateParserAction(
  rawText: unknown,
): Promise<ActionResult<AiUpdateParserResult>> {
  if (!messagesFeatureAvailable) {
    return unavailableAction({
      error: 'MESSAGES_FEATURE_UNAVAILABLE',
      message: 'The messages feature is not installed',
    });
  }

  const parsed = testUpdateParserSchema.safeParse(rawText);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid message parser input');
  }

  try {
    await requireAdminUser();
    const providers = await listActiveAiUpdateProviderConfigurations();
    const data = await parseUpdateWithAiPrimary(parsed.data, {
      providers,
      validateEndpoint: validateAiEndpoint,
    });
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to test the message parser'),
    };
  }
}

export async function upsertAiConfigurationForPage(input: unknown) {
  return toAiPageActionResult(await upsertAiConfiguration(input));
}

export async function deleteAiConfigurationForPage(id: number) {
  return toAiPageActionResult(await deleteAiConfiguration(id));
}

export async function swapAiConfigurationPriorityForPage(
  id: number,
  direction: 'up' | 'down',
) {
  return toAiPageActionResult(
    await swapAiConfigurationPriority(id, direction),
  );
}

export async function testAiConfigurationForPage(input: unknown) {
  return toAiPageActionResult(await testAiConfiguration(input));
}