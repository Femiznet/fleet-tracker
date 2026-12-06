import { z } from 'zod';
import type {
  AiChatMessage,
  AiProviderDependencies,
} from './ai-provider-failover';
import { runAiProviderFailover } from './ai-provider-failover';
import {
  parseDispatchDetails,
  type DispatchParseOptions,
  type DispatchParseResult,
} from './dispatch-parser';

export type AiDispatchProviderConfiguration =
  AiProviderDependencies['providers'][number];

export type AiDispatchParserDependencies = AiProviderDependencies;

export type AiDispatchParserProvenance = {
  stage: 'ai_verified' | 'regex_fallback';
  provider?: string;
  model?: string;
  fallbackReason?: string;
};

export type AiDispatchParserResult = {
  result: DispatchParseResult;
  provenance: AiDispatchParserProvenance;
};

const dispatchDataSchema = z
  .object({
    truckNumber: z.string().trim().min(1).max(40).nullable(),
    skidNumber: z.string().trim().min(1).max(40).nullable(),
    driverName: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .nullable()
      .optional()
      .catch(null),
    customerName: z.string().trim().min(1).max(160).nullable(),
    dateOut: z.string().trim().min(1).max(40).nullable().optional().catch(null),
    timeOut: z.string().trim().min(1).max(40).nullable().optional().catch(null),
    driverContact: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .nullable()
      .optional()
      .catch(null),
  })
  .strict();

const dispatchResponseSchema = z.object({ data: dispatchDataSchema }).strict();

type DispatchVerification =
  { success: true; result: DispatchParseResult } | { success: false };

function normalizeTruckNumber(value: string) {
  const normalized = value.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9-]{3,12}$/.test(normalized) && /\d/.test(normalized)
    ? normalized
    : null;
}

function normalizeSkidNumber(value: string) {
  const normalized = value.replace(/\s+/g, '').toUpperCase();
  return /^(?:[A-Z]{2,})?\d{3,}$/.test(normalized) ? normalized : null;
}

function normalizeCustomerName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function includesExactPhrase(rawText: string, value: string) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const pattern = words
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  return new RegExp(`(?:^|[^A-Z0-9])${pattern}(?=$|[^A-Z0-9])`, 'i').test(
    rawText,
  );
}

export function verifyAiDispatchResponse(
  output: unknown,
  rawText: string,
  options: DispatchParseOptions = {},
): DispatchVerification {
  const parsed = dispatchResponseSchema.safeParse(output);
  if (!parsed.success) return { success: false };

  const regexResult = parseDispatchDetails(rawText, options);
  const aiData = parsed.data.data;
  const rawTruckNumber = aiData.truckNumber;
  const rawSkidNumber = aiData.skidNumber;
  const truckNumber = aiData.truckNumber
    ? normalizeTruckNumber(aiData.truckNumber)
    : null;
  const skidNumber = aiData.skidNumber
    ? normalizeSkidNumber(aiData.skidNumber)
    : null;
  const regexTruckNumber = regexResult.data.truckNumber
    ? normalizeTruckNumber(regexResult.data.truckNumber)
    : null;
  const regexSkidNumber = regexResult.data.skidNumber
    ? normalizeSkidNumber(regexResult.data.skidNumber)
    : null;
  const regexCustomerName = regexResult.data.customerName
    ? normalizeCustomerName(regexResult.data.customerName)
    : null;

  if (
    (aiData.truckNumber && !truckNumber) ||
    (aiData.skidNumber && !skidNumber) ||
    (regexTruckNumber && truckNumber !== regexTruckNumber) ||
    (regexSkidNumber && skidNumber !== regexSkidNumber) ||
    (regexResult.data.customerName &&
      normalizeCustomerName(aiData.customerName ?? '') !== regexCustomerName) ||
    (rawTruckNumber && !includesExactPhrase(rawText, rawTruckNumber)) ||
    (rawSkidNumber && !includesExactPhrase(rawText, rawSkidNumber)) ||
    (aiData.customerName &&
      !includesExactPhrase(rawText, aiData.customerName)) ||
    regexResult.warnings.includes('multiple_skidNumbers')
  ) {
    return { success: false };
  }

  const data = {
    truckNumber,
    skidNumber,
    driverName: regexResult.data.driverName,
    customerName: aiData.customerName?.replace(/\s+/g, ' ').trim() || null,
    dateOut: regexResult.data.dateOut,
    timeOut: regexResult.data.timeOut,
    driverContact: regexResult.data.driverContact,
  };
  const warnings = [
    ...(data.truckNumber ? [] : ['missing_truckNumber']),
    ...(data.skidNumber ? [] : ['missing_skidNumber']),
    ...(data.customerName ? [] : ['missing_customerName']),
  ];

  return {
    success: true,
    result: {
      status: warnings.length > 0 ? 'needs_review' : 'ok',
      data,
      warnings,
    },
  };
}

function dispatchMessages(rawText: string): AiChatMessage[] {
  return [
    {
      role: 'system',
      content: [
        'Extract one truck dispatch from the supplied message. Return only JSON shaped as {"data":{"truckNumber":null,"skidNumber":null,"driverName":null,"customerName":null,"dateOut":null,"timeOut":null,"driverContact":null}}.',
        'The critical fields are truckNumber, skidNumber, and customerName (the customer geofence text). Copy each exactly from the message; do not infer, correct, or invent identifiers or customer names. These values must match database records later.',
        'If a critical field is missing or unclear, return null for it. If more than one skid number is listed, do not choose one; return null for skidNumber.',
        'Other fields are optional. Extract them only when explicit; invalid or missing date, time, driver name, or contact must not affect the critical fields.',
      ].join(' '),
    },
    { role: 'user', content: rawText },
  ];
}

function regexFallback(
  rawText: string,
  options: DispatchParseOptions,
  fallbackReason: string,
): AiDispatchParserResult {
  return {
    result: parseDispatchDetails(rawText, options),
    provenance: { stage: 'regex_fallback', fallbackReason },
  };
}

export async function parseDispatchDetailsWithAiPrimary(
  rawText: string,
  dependencies: AiDispatchParserDependencies,
  options: DispatchParseOptions = {},
): Promise<AiDispatchParserResult> {
  const providersResult = await runAiProviderFailover<AiDispatchParserResult>(
    dependencies,
    dispatchMessages(rawText),
    (content, provider) => {
      let output: unknown;
      try {
        output = JSON.parse(content);
      } catch {
        return { accepted: false };
      }

      const verification = verifyAiDispatchResponse(output, rawText, options);
      return verification.success
        ? {
            accepted: true,
            value: {
              result: verification.result,
              provenance: {
                stage: 'ai_verified' as const,
                provider: provider.provider,
                model: provider.model,
              },
            },
          }
        : { accepted: false };
    },
    400,
  );

  if (providersResult.success) return providersResult.value;
  return regexFallback(rawText, options, providersResult.reason);
}
