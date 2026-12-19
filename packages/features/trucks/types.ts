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
