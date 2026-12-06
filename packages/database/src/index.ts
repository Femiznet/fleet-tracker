import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

declare global {
  interface CloudflareEnv {
    HYPERDRIVE?: { connectionString: string };
  }
}

function getDatabaseUrl(): string {
  if (process.env.MODE === 'dev' && process.env.ENVIRONMENT === 'development') {
    const developmentUrl = process.env.DEV_DATABASE_URL;
    if (!developmentUrl) {
      throw new Error('DEV_DATABASE_URL is required when MODE=dev');
    }
    return developmentUrl;
  }

  let databaseUrl;

  try {
    const hyperdrive = getCloudflareContext().env.HYPERDRIVE;
    if (hyperdrive) {
      databaseUrl = hyperdrive.connectionString;
    } else {
      databaseUrl = process.env.DATABASE_URL;
    };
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

function createDatabase() {
  const pool = new Pool({
    connectionString: getDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
  });
  return drizzle(pool);
}

export const db = new Proxy({} as ReturnType<typeof drizzle>, {
  get(_target, property) {
    const database = createDatabase();
    const value = Reflect.get(database, property, database);
    return typeof value === 'function' ? value.bind(database) : value;
  },
});

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function dbtx(tx?: DbTransaction) {
  return tx ?? db;
}
