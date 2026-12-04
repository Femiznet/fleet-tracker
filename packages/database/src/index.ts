import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

declare global {
  interface CloudflareEnv {
    HYPERDRIVE?: { connectionString: string };
  }
}

let database: ReturnType<typeof drizzle> | undefined;

function getDatabaseUrl(): string {
  if (process.env.MODE === 'dev') {
    const developmentUrl = process.env.DEV_DATABASE_URL;
    if (!developmentUrl) {
      throw new Error('DEV_DATABASE_URL is required when MODE=dev');
    }

    return developmentUrl;
  }

  let databaseUrl = process.env.DATABASE_URL;

  try {
    const hyperdrive = getCloudflareContext().env.HYPERDRIVE;
    if (hyperdrive) databaseUrl = hyperdrive.connectionString;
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

  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL or a Cloudflare HYPERDRIVE binding is required',
    );
  }

  return databaseUrl;
}

function getDatabase() {
  if (!database) {
    const pool = new Pool({
      connectionString: getDatabaseUrl(),
      max: 1,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 10_000,
    });
    database = drizzle(pool);
  }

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
