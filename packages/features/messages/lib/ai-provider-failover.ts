export interface AiProviderConfiguration {
  provider: string;
  model: string;
  endpointUrl: string;
  apiKey: string;
}

export interface AiProviderDependencies {
  providers: readonly AiProviderConfiguration[];
  requestEndpoint: (
    endpointUrl: string,
    init: RequestInit,
  ) => Promise<Response>;
}

export interface AiChatMessage {
  role: 'system' | 'user';
  content: string;
}

export type AiProviderVerification<T> =
  { accepted: true; value: T } | { accepted: false; reason?: string };

export type AiProviderFailoverResult<T> =
  { success: true; value: T } | { success: false; reason: string };

const TOTAL_TIMEOUT_MS = 30_000;
const ATTEMPT_TIMEOUT_MS = 12_000;
const MAX_RESPONSE_BYTES = 32_000;

function raceWithSignal<T>(promise: Promise<T>, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(signal.reason);

  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      cleanup();
      reject(signal.reason);
    };

    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
  });
}

async function readBoundedResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty provider response');

  const decoder = new TextDecoder();
  let bytesRead = 0;
  let content = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('Provider response exceeded size limit');
      }
      content += decoder.decode(value, { stream: true });
    }

    return content + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function getChatContent(payload: unknown): string | null {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('choices' in payload)
  ) {
    return null;
  }

  const choices = payload.choices;
  if (
    !Array.isArray(choices) ||
    typeof choices[0] !== 'object' ||
    choices[0] === null
  ) {
    return null;
  }
  const message = choices[0].message;
  if (
    typeof message !== 'object' ||
    message === null ||
    !('content' in message)
  ) {
    return null;
  }

  return typeof message.content === 'string' ? message.content : null;
}

export async function runAiProviderFailover<T>(
  dependencies: AiProviderDependencies,
  messages: readonly AiChatMessage[],
  verify: (
    content: string,
    provider: AiProviderConfiguration,
  ) => AiProviderVerification<T>,
  maxTokens?: number,
): Promise<AiProviderFailoverResult<T>> {
  if (dependencies.providers.length === 0) {
    return { success: false, reason: 'No active AI configurations' };
  }

  const startedAt = Date.now();
  const totalSignal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
  let sawVerifierRejection = false;
  const verifierFailureReasons = new Set<string>();
  let sawTimeout = false;
  let sawRateLimit = false;
  const responseStatuses = new Set<number>();
  let requestFailure: string | undefined;
  let sawInvalidResponse = false;

  for (const provider of dependencies.providers) {
    const remaining = TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
    if (remaining <= 0 || totalSignal.aborted) {
      sawTimeout = true;
      break;
    }

    const attemptSignal = AbortSignal.timeout(
      Math.min(ATTEMPT_TIMEOUT_MS, remaining),
    );
    const signal = AbortSignal.any([totalSignal, attemptSignal]);

    try {
      const response = await raceWithSignal(
        dependencies.requestEndpoint(provider.endpointUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${provider.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: provider.model,
            temperature: 0,
            response_format: { type: 'json_object' },
            ...(maxTokens === undefined ? {} : { max_tokens: maxTokens }),
            messages,
          }),
          redirect: 'manual',
          signal,
        }),
        signal,
      );

      if (response.status === 429) {
        sawRateLimit = true;
        responseStatuses.add(response.status);
        await raceWithSignal(
          response.body?.cancel() ?? Promise.resolve(),
          signal,
        );
        continue;
      }
      if (!response.ok) {
        responseStatuses.add(response.status);
        await raceWithSignal(
          response.body?.cancel() ?? Promise.resolve(),
          signal,
        );
        continue;
      }

      const responseText = await raceWithSignal(
        readBoundedResponse(response),
        signal,
      );
      let payload: unknown;
      try {
        payload = JSON.parse(responseText);
      } catch {
        sawInvalidResponse = true;
        continue;
      }
      const content = getChatContent(payload);
      if (content === null) {
        sawInvalidResponse = true;
        continue;
      }

      const verification = verify(content, provider);
      if (verification.accepted) {
        return { success: true, value: verification.value };
      }
      sawVerifierRejection = true;
      if (verification.reason) {
        verifierFailureReasons.add(verification.reason);
      }
    } catch (error) {
      if (totalSignal.aborted) {
        sawTimeout = true;
        break;
      }
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        sawTimeout = true;
      } else {
        if (error instanceof Error && error.message.startsWith('Endpoint ')) {
          requestFailure = error.message;
        } else if (
          error instanceof Error &&
          error.name === 'AiEndpointValidationError'
        ) {
          requestFailure = error.message;
        } else if (error instanceof Error) {
          let safeMessage = error.message;
          if (provider.apiKey) {
            safeMessage = safeMessage.replaceAll(provider.apiKey, '[REDACTED]');
          }
          safeMessage = safeMessage
            .replaceAll(provider.endpointUrl, '[REDACTED_ENDPOINT]')
            .replace(/Bearer\s+[^\s]+/gi, 'Bearer [REDACTED]')
            .replace(/api[_-]?key[=:]\s*[^\s]+/gi, 'API key [REDACTED]')
            .slice(0, 200);
          requestFailure = safeMessage
            ? `AI provider request failed (${error.name}: ${safeMessage})`
            : `AI provider request failed (${error.name})`;
        } else {
          requestFailure = 'AI provider request failed (unknown error)';
        }
      }
    }
  }

  return {
    success: false,
    reason: sawVerifierRejection
      ? verifierFailureReasons.size > 0
        ? `AI responses failed verification: ${[...verifierFailureReasons].join('; ')}`
        : 'AI responses failed verification'
      : sawTimeout
        ? 'AI provider request timed out'
        : responseStatuses.size > 0
          ? sawRateLimit && responseStatuses.size === 1
            ? 'AI provider rate limit encountered'
            : `AI provider returned HTTP ${[...responseStatuses].join(', ')}`
          : sawRateLimit
            ? 'AI provider rate limit encountered'
            : (requestFailure ??
              (sawInvalidResponse
                ? 'AI provider returned an invalid response'
                : 'All AI providers failed')),
  };
}
