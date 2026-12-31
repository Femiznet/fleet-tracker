import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

declare global {
  interface CloudflareEnv {
    HYPERDRIVE?: { connectionString: string };
  }
}

function getExternalDatabaseUrl() {
  try {
    const hyperdrive = getCloudflareContext().env.HYPERDRIVE;
    if (hyperdrive) {
      return hyperdrive.connectionString;
    }
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes(
        '`getCloudflareContext` has been called without having called `initOpenNextCloudflareForDev`',
      )
    ) {
      throw error;
    }
  }
}

function getDatabaseUrl(): string {
  let databaseUrl: string | null | undefined;

  if (process.env.ENVIRONMENT === 'development') {
    databaseUrl = process.env.DEV_DATABASE_URL;
  } else if (process.env.ENVIRONMENT === 'preview') {
    databaseUrl = process.env.PREVIEW_DATABASE_URL;
  } else if (process.env.ENVIRONMENT === 'production') {
    try {
      databaseUrl = getExternalDatabaseUrl();
    } catch (error: unknown) {
      console.error(
        `An Error occured while loading external database url ${error}. Defaulting to DATABASE_URL`,
      );
      databaseUrl = process.env.DATABASE_URL;
    }
  } else {
    throw new Error(
      'ENVIRONMENT var must be one of; development | preview | production',
    );
  }

  if (!databaseUrl) {
    throw new Error('NO DATABASE URL WAS PROVIDED');
  }

  return databaseUrl;
}

function getDatabase() {
  const connectionString = getDatabaseUrl();

  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 1000,
  });

  const database = drizzle(pool);

  return database;
}

export const db = new Proxy({} as ReturnType<typeof drizzle>, {
  get(_target, property) {
    const database = getDatabase();
    const value = Reflect.get(database, property, database);
    return typeof value === 'function' ? value.bind(database) : value;
  },
});

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function dbtx(tx?: DbTransaction) {
  return tx ?? db;
}

export * from "./schema";
