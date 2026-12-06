import { z } from 'zod';
import {
  parseAvailableTrucks,
  parseUpdate,
  type AvailableTrucks,
  type CustomerUpdateMessage,
  type ParseResult,
} from './update-parser';
import {
  runAiProviderFailover,
  type AiProviderConfiguration,
  type AiProviderDependencies,
} from './ai-provider-failover';

export type AiUpdateProviderConfiguration = AiProviderConfiguration;

export type AiUpdateParserDependencies = AiProviderDependencies;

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
    z.array(z.string().min(1).max(100)).max(100),
  ])
  .nullable();

const truckPlateSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{3,12}$/)
  .refine((plate) => /\d/.test(plate));

const aiAvailableTrucksSchema = z
  .union([
    z
      .object({
        count: z.number().int().min(0).max(99).nullable(),
        plates: z.array(truckPlateSchema).max(100),
      })
      .strict(),
    z.number().int().min(0).max(99),
    z.array(truckPlateSchema).max(100),
    z.string().trim().min(1).max(500),
  ])
  .nullable();

const aiDataSchema = z
  .object({
    PRMS: z
      .array(
        z
          .object({
            id: z
              .union([
                z.number().int(),
                z.string().regex(/^\d+$/).transform(Number),
              ])
              .pipe(z.number().int().min(0).max(20)),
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
    availabletrucks: aiAvailableTrucksSchema,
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
    if (/^(?:nil|nill|none|n\/a|na|no|nothing|-|)$/i.test(entry.trim())) {
      continue;
    }

    const matches = entry.match(/(?:[A-Za-z]{2,}\s*)?\d{3,}/g) ?? [];
    if (matches.length === 0) return null;
    parsed.push(...matches.map((match) => match.replace(/\s+/g, '').toUpperCase()));
  }

  return parsed;
}

function normalizeAvailableTrucks(
  value: z.infer<typeof aiAvailableTrucksSchema>,
): AvailableTrucks | null {
  if (value === null) return { count: null, plates: [] };
  if (typeof value === 'number') return { count: value, plates: [] };
  if (typeof value === 'string') {
    const parsed = parseAvailableTrucks(value);
    return parsed.warn ? null : parsed.value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return { count: null, plates: [] };
    const parsed = parseAvailableTrucks(value.join(','));
    return parsed.warn ? null : parsed.value;
  }
  return value;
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
    const invalidPaths = [
      ...new Set(
        parsed.error.issues.map((issue) =>
          issue.path.length > 0 ? issue.path.map(String).join('.') : 'root',
        ),
      ),
    ].slice(0, 5);
    return {
      success: false,
      reason: `AI response did not match the update schema (${invalidPaths.join(', ') || 'unknown fields'})`,
    };
  }

  const modelData = parsed.data.data;
  const sourceData = parseUpdate(rawText).data;
  const modelIds = modelData.PRMS.map((reading) => reading.id);
  const sourceIds = sourceData.PRMS.map((reading) => reading.id);
  const sameIds = (left: number[], right: number[]) =>
    left.length === right.length && left.every((id) => right.includes(id));

  if (
    modelIds.length !== sourceIds.length ||
    new Set(modelIds).size !== modelIds.length
  ) {
    return {
      success: false,
      reason: 'AI response contained invalid PRMS IDs',
    };
  }

  const zeroBasedIds = modelIds.map((_, index) => index);
  const oneBasedIds = modelIds.map((_, index) => index + 1);
  let prmsIdMap: Map<number, number>;
  if (sameIds(modelIds, sourceIds)) {
    prmsIdMap = new Map(sourceIds.map((id) => [id, id]));
  } else if (sameIds(modelIds, zeroBasedIds)) {
    prmsIdMap = new Map(zeroBasedIds.map((id, index) => [id, sourceIds[index]]));
  } else if (sameIds(modelIds, oneBasedIds)) {
    prmsIdMap = new Map(oneBasedIds.map((id, index) => [id, sourceIds[index]]));
  } else {
    return {
      success: false,
      reason: 'AI response contained invalid PRMS IDs',
    };
  }

  const prms = [];
  for (const reading of modelData.PRMS) {
    const id = prmsIdMap.get(reading.id);
    if (id === undefined) {
      return {
        success: false,
        reason: 'AI response contained invalid PRMS IDs',
      };
    }
    prms.push({ ...reading, id });
  }
  const sharedInUseSkids = skidValues(prms[0].skidinuse);
  const standbySkids = skidValues(modelData.standbyskid);
  const emptySkids = skidValues(modelData.emptyskid);
  const availableTrucks = normalizeAvailableTrucks(
    modelData.availabletrucks,
  );
  if (
    sharedInUseSkids === null ||
    standbySkids === null ||
    emptySkids === null ||
    availableTrucks === null ||
    prms.some(
      (reading) =>
        JSON.stringify(skidValues(reading.skidinuse)) !==
        JSON.stringify(sharedInUseSkids),
    )
  ) {
    return { success: false, reason: 'AI response contained invalid skid IDs' };
  }

  const data: CustomerUpdateMessage = {
    ...modelData,
    PRMS: prms.map((reading) => ({
      ...reading,
      skidinuse: sharedInUseSkids,
    })),
    standbyskid: standbySkids,
    emptyskid: emptySkids,
    availabletrucks: availableTrucks,
  };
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

  if (data.PRMS.some((reading) => reading.pressure !== data.PRMS[0].pressure)) {
    return {
      success: false,
      reason: 'AI response contained inconsistent shared pressure',
    };
  }
  const extractedSkids = [
    ...sharedInUseSkids,
    ...standbySkids,
    ...emptySkids,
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
  const providerResult = await runAiProviderFailover<AiUpdateParserResult>(
    dependencies,
    [
      {
        role: 'system',
        content: [
          'Extract a station update and return only JSON shaped as {"data":{"PRMS":[{"id":1,"pressure":null,"flowrate":null,"totalflow":null,"skidinuse":[]}],"outletpressure":null,"standbyskid":[],"emptyskid":[],"availabletrucks":{"count":null,"plates":[]},"reportedAt":null},"warnings":[]}.',
          'Use the exact field names shown. Use numeric values or null for scalar measurements, and [] for absent list fields. Pressure and skid-in-use are shared across PRMS readings; map numbered flow-rate and total-flow values to their matching PRMS IDs.',
          'Pressure must be 0–350, flowrate 0–5000, totalflow 0–1000000000, and outletpressure 0–60. Do not guess when a value is ambiguous, including copy-paste values like "1:0 100Scm/h"; leave it null and add a warning.',
          'Always return skid fields as arrays of IDs; use [] when absent. Collect skid IDs from lists, parentheses, and multiline text. For a value like "1(5210)", return ["5210"] and omit the count. Preserve IDs exactly.',
          'Return availabletrucks as an object with a numeric count or null and a plates array; use {"count":null,"plates":[]} when absent.',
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
    (content, provider) => {
      if (process.env.NODE_ENV === 'development') {
        console.log('[AI update parser raw model output]');
        console.log(content);
      }

      let aiOutput: unknown;
      try {
        aiOutput = JSON.parse(content);
      } catch {
        return { accepted: false };
      }

      const verification = verifyAiUpdateResponse(aiOutput, rawText);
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
        : { accepted: false, reason: verification.reason };
    },
  );

  if (providerResult.success) return providerResult.value;
  return regexFallback(rawText, providerResult.reason);
}
