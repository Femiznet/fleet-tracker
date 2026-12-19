import { withQuery } from '../global/validate';
import {
  createRequestFailure,
  reportUnexpectedFailure,
} from '../global/errors';
import { decryptAiApiKey } from '../lib/encryptions';
import { AiEndpointValidationError, fetchAiEndpoint } from '../lib/endpoints';
import type { DbOrTx, ServiceResult } from '../global/types';
import {
  deleteAiConfigurationRecord,
  getAiConfigurationTestCredentials,
  listAiConfigurationRecords,
  listActiveAiProviderConfigurations,
  swapAiConfigurationPriorityRecord,
  upsertAiConfigurationRecord,
} from '../queries';
import type {
  AiConfigurationDto,
  DeleteAiConfigurationParams,
  SwapAiPriorityParams,
  TestAiConfigurationParams,
  TestAiConfigurationResult,
  UpsertAiConfigurationParams,
} from '../types';

export function listAiConfigurations({ db }: DbOrTx) {
  return withQuery({
    operation: 'ai.configuration.list',
    query: () => listAiConfigurationRecords({ db }),
  });
}

export function listActiveAiProviders({ db }: DbOrTx) {
  return withQuery<
    Awaited<ReturnType<typeof listActiveAiProviderConfigurations>>
  >({
    operation: 'ai.configuration.list-active-providers',
    query: () => listActiveAiProviderConfigurations({ db }),
  });
}

export async function upsertAiConfiguration({
  db,
  ...input
}: UpsertAiConfigurationParams): Promise<ServiceResult<AiConfigurationDto>> {
  if (input.id === undefined && !input.apiKey) {
    return createRequestFailure({
      operation: 'ai.configuration.upsert',
      stage: 'service',
      code: 'API_KEY_REQUIRED',
      message: 'Enter an API key for a new configuration',
    });
  }

  const result = await withQuery<
    Awaited<ReturnType<typeof upsertAiConfigurationRecord>>
  >({
    operation: 'ai.configuration.upsert',
    query: () => upsertAiConfigurationRecord({ db, ...input }),
  });

  if (!result.success) {
    return result;
  }

  if (result.data === null) {
    return createRequestFailure({
      operation: 'ai.configuration.upsert',
      stage: 'service',
      code: 'AI_CONFIGURATION_NOT_FOUND',
      message: 'AI configuration not found',
    });
  }

  return { success: true, data: result.data };
}

export async function deleteAiConfiguration({
  id,
  db,
}: DeleteAiConfigurationParams) {
  const result = await withQuery<
    Awaited<ReturnType<typeof deleteAiConfigurationRecord>>
  >({
    operation: 'ai.configuration.delete',
    query: () => deleteAiConfigurationRecord({ db, id }),
  });

  if (result.success && result.data === null) {
    return createRequestFailure({
      operation: 'ai.configuration.delete',
      stage: 'service',
      code: 'AI_CONFIGURATION_NOT_FOUND',
      message: 'AI configuration not found',
    });
  }

  return result;
}

export async function swapAiConfigurationPriority({
  id,
  direction,
  db,
}: SwapAiPriorityParams) {
  const result = await withQuery<
    Awaited<ReturnType<typeof swapAiConfigurationPriorityRecord>>
  >({
    operation: 'ai.configuration.priority.swap',
    query: () => swapAiConfigurationPriorityRecord({ db, id, direction }),
  });

  if (
    result.success &&
    !result.data.some((configuration) => configuration.id === id)
  ) {
    return createRequestFailure({
      operation: 'ai.configuration.priority.swap',
      stage: 'service',
      code: 'AI_CONFIGURATION_NOT_FOUND',
      message: 'AI configuration not found',
    });
  }

  return result;
}

export async function testAiConfiguration({
  db,
  manageRuntime,
  ...input
}: TestAiConfigurationParams): Promise<
  ServiceResult<TestAiConfigurationResult>
> {
  const operation = 'ai.configuration.test';
  let endpointUrl: string;
  let model: string;
  let apiKey: string;

  if ('id' in input) {
    const result = await withQuery({
      operation,
      query: () => getAiConfigurationTestCredentials({ db, id: input.id }),
    });
    if (!result.success) return result;
    if (!result.data) {
      return createRequestFailure({
        operation,
        stage: 'service',
        code: 'AI_CONFIGURATION_NOT_FOUND',
        message: 'AI configuration not found',
      });
    }

    endpointUrl = input.endpointUrl ?? result.data.endpointUrl;
    model = input.model ?? result.data.model;
    try {
      apiKey = decryptAiApiKey(result.data.encryptedApiKey);
    } catch (error) {
      return reportUnexpectedFailure({
        operation,
        stage: 'service',
        code: 'AI_CONFIGURATION_CREDENTIALS_INVALID',
        message: 'Stored AI credentials could not be read',
        error,
      });
    }
  } else {
    ({ endpointUrl, model, apiKey } = input);
  }

  const startedAt = performance.now();
  let response: Response;
  try {
    response = await fetchAiEndpoint(
      endpointUrl,
      {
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
      },
      { manageRuntime },
    );
    await response.body?.cancel();
  } catch (error) {
    if (error instanceof AiEndpointValidationError) {
      return createRequestFailure({
        operation,
        stage: 'validation',
        code: 'AI_TEST_CONFIGURATION_INVALID',
        message: error.message,
      });
    }

    const timedOut =
      error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError');
    return reportUnexpectedFailure({
      operation,
      stage: 'service',
      code: timedOut ? 'AI_TEST_TIMEOUT' : 'AI_TEST_CONNECTION_FAILED',
      message: timedOut
        ? 'Connection test timed out'
        : 'Could not connect to the configured endpoint',
      error,
    });
  }

  if (response.status === 429) {
    return createRequestFailure({
      operation,
      stage: 'service',
      code: 'AI_PROVIDER_RATE_LIMITED',
      message: 'Provider rate limit reached (HTTP 429)',
    });
  }
  if (!response.ok) {
    return createRequestFailure({
      operation,
      stage: 'service',
      code: 'AI_PROVIDER_REQUEST_FAILED',
      message:
        response.status === 401 || response.status === 403
          ? 'Provider rejected the API key'
          : `Provider returned HTTP ${response.status}`,
    });
  }

  return {
    success: true,
    data: {
      ok: true,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
    },
  };
}
