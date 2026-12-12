import { z } from 'zod';
import {
  aiConfigDtoSchema,
  deleteAiSchema,
  selectAiConfigSchema,
  SwapAiPrioritySchema,
  testAiSchema,
  upsertAiSchema,
} from './schema';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

type EmptySchema = Record<string, unknown>;

export type DbOrTx<T = unknown> = {
  db: PgDatabase<
    PgQueryResultHKT,
    EmptySchema,
    ExtractTablesWithRelations<EmptySchema>
  >;
} & T;

export type AiConfigurationRow = z.infer<typeof selectAiConfigSchema>;
export type AiConfigurationDto = z.infer<typeof aiConfigDtoSchema>;

export type UpsertAiConfigurationInput = z.infer<typeof upsertAiSchema>;
export type UpsertAiConfigurationParams = DbOrTx<UpsertAiConfigurationInput>;

export type DeleteAiConfigurationParams = DbOrTx<
  z.infer<typeof deleteAiSchema>
>;
export type SwapAiPriorityParams = DbOrTx<z.infer<typeof SwapAiPrioritySchema>>;
export type TestAiConfigurationParams = DbOrTx<z.infer<typeof testAiSchema>>;
export type TestAiConfigurationResult = { ok: true; latencyMs: number };
