import { z } from 'zod';
import {
  parseUpdate,
  type CustomerUpdateMessage,
  type ParseResult,
} from './update-parser';

const TOTAL_TIMEOUT_MS = 15_000;
const ATTEMPT_TIMEOUT_MS = 7_000;
const MAX_RESPONSE_BYTES = 32_000;

export type AiUpdateProviderConfiguration = {
  provider: string;
  model: string;
  endpointUrl: string;
  apiKey: string;
};

export type AiUpdateParserDependencies = {
  providers: readonly AiUpdateProviderConfiguration[];
  validateEndpoint: (endpointUrl: string) => Promise<URL>;
  fetcher?: typeof fetch;
};

export type AiUpdateParserProvenance = {
  stage: 'ai_verified' | 'regex_fallback';
  provider?: string;
  model?: string;
  fallbackReason?: string;
};

export type AiUpdateParserResult = {
  result: ParseResult;
  provenance: AiUpdateParserProvenance;
};

const skidsSchema = z
  .union([
    z.string().min(1).max(100),
    z.array(z.string().min(1).max(100)).min(2).max(100),
  ])
  .nullable();

const aiDataSchema = z
  .object({
    PRMS: z
      .array(
        z
          .object({
            id: z.number().int().min(1).max(9),
            pressure: z.number().nullable(),
            flowrate: z.number().nullable(),
            totalflow: z.number().nullable(),
            skidinuse: skidsSchema,
          })
          .strict(),
      )
      .min(1)
      .max(20),
    outletpressure: z.number().nullable(),
    standbyskid: skidsSchema,
    emptyskid: skidsSchema,
    availabletrucks: z
      .union([
        z.number().int().min(0).max(99),
        z
          .array(
            z
              .string()
              .regex(/^[A-Z0-9-]{3,12}$/)
              .refine((plate) => /\d/.test(plate)),
          )
          .min(1)
          .max(100),
      ])
      .nullable(),
    reportedAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
      .nullable(),
  })
  .strict();

const aiResponseSchema = z
  .object({
    data: aiDataSchema,
    warnings: z.array(z.string().trim().min(1).max(160)).max(30),
  })
  .strict();

type VerificationResult =
  { success: true; result: ParseResult } | { success: false; reason: string };

function skidValues(value: string | string[] | null): string[] | null {
  if (value === null) return [];
  const entries = Array.isArray(value) ? value : [value];
  const parsed: string[] = [];

  for (const entry of entries) {
    const match = /^(?:[A-Za-z]{2,}\s*)?\d{3,}$/.exec(entry.trim());
    if (!match) return null;
    parsed.push(entry.replace(/\s+/g, '').toUpperCase());
  }

  return parsed;
}

function sourceSkids(rawText: string) {
  const found = new Set<string>();
  for (const match of rawText.matchAll(
    /(?:^|\D)((?:[A-Za-z]{2,}\s*)?\d{3,})(?=\D|$)/g,
  )) {
    found.add(match[1].replace(/\s+/g, '').toUpperCase());
  }
  return found;
}

function getDataWarnings(data: CustomerUpdateMessage) {
  const warnings: string[] = [];
  const numbered =
    data.PRMS.length > 1 || data.PRMS.some((reading) => reading.id !== 1);

  for (const reading of data.PRMS) {
    const suffix = numbered ? `_prms${reading.id}` : '';
    if (reading.pressure === null) warnings.push(`missing_pressure${suffix}`);
    if (reading.flowrate === null) warnings.push(`missing_flowrate${suffix}`);
    if (reading.totalflow === null) warnings.push(`missing_totalflow${suffix}`);
  }

  const inUseSkids = data.PRMS.flatMap(
    (reading) => skidValues(reading.skidinuse) ?? [],
  );
  const idle = data.PRMS.every(
    (reading) => reading.flowrate === 0 && reading.pressure === 0,
  );
  if (inUseSkids.length === 0 && !idle) {
    warnings.push('missing_skidinuse');
  }

  const standbySkids = skidValues(data.standbyskid) ?? [];
  if (inUseSkids.some((skid) => standbySkids.includes(skid))) {
    warnings.push('skid_in_use_and_standby');
  }

  return warnings;
}

function getSourceWarnings(rawText: string) {
  return parseUpdate(rawText).warnings.filter((warning) =>
    /^(?:ambiguous_|out_of_range_|trucks_unparsed)/.test(warning),
  );
}

export function verifyAiUpdateResponse(
  output: unknown,
  rawText: string,
): VerificationResult {
  const parsed = aiResponseSchema.safeParse(output);
  if (!parsed.success) {
    return {
      success: false,
      reason: 'AI response did not match the update schema',
    };
  }

  const { data } = parsed.data;
  const numericValues = [
    ...data.PRMS.flatMap((reading) => [
      { key: 'pressure', value: reading.pressure, min: 0, max: 350 },
      { key: 'flowrate', value: reading.flowrate, min: 0, max: 5000 },
      { key: 'totalflow', value: reading.totalflow, min: 0, max: 1e9 },
    ]),
    { key: 'outletpressure', value: data.outletpressure, min: 0, max: 60 },
  ];
  if (
    numericValues.some(
      ({ value, min, max }) => value !== null && (value < min || value > max),
    )
  ) {
    return {
      success: false,
      reason: 'AI response contained an out-of-range value',
    };
  }

  if (
    new Set(data.PRMS.map((reading) => reading.id)).size !== data.PRMS.length
  ) {
    return {
      success: false,
      reason: 'AI response contained duplicate PRMS IDs',
    };
  }

  const sharedInUseSkids = skidValues(data.PRMS[0].skidinuse);
  if (data.PRMS.some((reading) => reading.pressure !== data.PRMS[0].pressure)) {
    return {
      success: false,
      reason: 'AI response contained inconsistent shared pressure',
    };
  }
  if (
    sharedInUseSkids === null ||
    data.PRMS.some(
      (reading) =>
        JSON.stringify(skidValues(reading.skidinuse)) !==
        JSON.stringify(sharedInUseSkids),
    )
  ) {
    return { success: false, reason: 'AI response contained invalid skid IDs' };
  }

  const extractedSkids = [
    ...sharedInUseSkids,
    ...(skidValues(data.standbyskid) ?? []),
    ...(skidValues(data.emptyskid) ?? []),
  ];
  const messageSkids = sourceSkids(rawText);
  if (extractedSkids.some((skid) => !messageSkids.has(skid))) {
    return {
      success: false,
      reason: 'AI response included a skid ID absent from the message',
    };
  }

  const warnings = Array.from(
    new Set([
      ...parsed.data.warnings,
      ...getDataWarnings(data),
      ...getSourceWarnings(rawText),
    ]),
  );
  return {
    success: true,
    result: {
      status: warnings.length > 0 ? 'needs_review' : 'ok',
      data,
      warnings,
    },
  };
}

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

function regexFallback(
  rawText: string,
  fallbackReason: string,
): AiUpdateParserResult {
  return {
    result: parseUpdate(rawText),
    provenance: { stage: 'regex_fallback', fallbackReason },
  };
}

export async function parseUpdateWithAiPrimary(
  rawText: string,
  dependencies: AiUpdateParserDependencies,
  messageTimestamp?: string,
): Promise<AiUpdateParserResult> {
  if (dependencies.providers.length === 0) {
    return regexFallback(rawText, 'No active AI configurations');
  }

  const startedAt = Date.now();
  const totalSignal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
  const fetcher = dependencies.fetcher ?? fetch;
  let sawVerifierRejection = false;
  let sawTimeout = false;
  let sawRateLimit = false;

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
      const endpoint = await raceWithSignal(
        dependencies.validateEndpoint(provider.endpointUrl),
        signal,
      );
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: provider.model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: [
                'Extract a station update and return only JSON shaped as {"data":{"PRMS":[{"id":1,"pressure":null,"flowrate":null,"totalflow":null,"skidinuse":null}],"outletpressure":null,"standbyskid":null,"emptyskid":null,"availabletrucks":null,"reportedAt":null},"warnings":[]}.',
                'Use the exact field names shown, numeric values or null (never numeric strings), and null for absent fields. Pressure and skid-in-use are shared across PRMS readings; map numbered flow-rate and total-flow values to their matching PRMS IDs.',
                'Pressure must be 0–350, flowrate 0–5000, totalflow 0–1000000000, and outletpressure 0–60. Do not guess when a value is ambiguous, including copy-paste values like "1:0 100Scm/h"; leave it null and add a warning.',
                'Collect skid IDs from lists, parentheses, and multiline text. Return one skid as a string and multiple skids as an array, preserving their IDs exactly.',
                'Use reportedAt only for a date/time written in the message, formatted YYYY-MM-DDTHH:mm:ss; never infer it from the WhatsApp received timestamp. A header such as @11:58AM without a written date is not a reportedAt value.',
              ].join(' '),
            },
            {
              role: 'user',
              content: JSON.stringify({
                message: rawText,
                whatsappReceivedAt: messageTimestamp ?? null,
              }),
            },
          ],
        }),
        redirect: 'error',
        signal,
      });

      if (response.status === 429) {
        sawRateLimit = true;
        await raceWithSignal(
          response.body?.cancel() ?? Promise.resolve(),
          signal,
        );
        continue;
      }
      if (!response.ok) {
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
      const providerResponse: unknown = JSON.parse(responseText);
      const content = getChatContent(providerResponse);
      if (!content) continue;

      let aiOutput: unknown;
      try {
        aiOutput = JSON.parse(content);
      } catch {
        continue;
      }

      const verification = verifyAiUpdateResponse(aiOutput, rawText);
      if (!verification.success) {
        sawVerifierRejection = true;
        continue;
      }

      return {
        result: verification.result,
        provenance: {
          stage: 'ai_verified',
          provider: provider.provider,
          model: provider.model,
        },
      };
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
      }
    }
  }

  return regexFallback(
    rawText,
    sawVerifierRejection
      ? 'AI responses failed verification'
      : sawTimeout
        ? 'AI provider request timed out'
        : sawRateLimit
          ? 'AI provider rate limit encountered'
          : 'All AI providers failed',
  );
}
