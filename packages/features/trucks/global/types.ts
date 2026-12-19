import z from 'zod';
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

export type RequestStage = 'validation' | 'service' | 'query';

export type RequestFailure = {
  operation: string;
  stage: RequestStage;
  code: string;
  message: string;
  requestId: string;
  details?: ReturnType<typeof z.treeifyError>;
};

export type ValidationResult<T> =
  { success: true; data: T } | { success: false; error: RequestFailure };

export type ServiceResult<T> =
  { success: true; data: T } | { success: false; error: RequestFailure };

export type ValidateParams<T extends z.ZodType> = {
  schema: T;
  data: unknown;
  operation: string;
};

export type WithQueryParams<TResult> = {
  operation: string;
  query: () => Promise<TResult>;
};
