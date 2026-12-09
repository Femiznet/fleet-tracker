import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

declare global {
  interface CloudflareEnv {
    HYPERDRIVE?: { connectionString: string };
  }
}

function getDatabaseUrl(): { url: string; isCloudflare: boolean } {
  if (
    process.env.MODE === 'dev' &&
    process.env.ENVIRONMENT === 'development'
  ) {
    const developmentUrl = process.env.DEV_DATABASE_URL;
    if (!developmentUrl) {
      throw new Error('DEV_DATABASE_URL is required when MODE=dev');
    }
    return { url: developmentUrl, isCloudflare: false };
  }

  try {
    const hyperdrive = getCloudflareContext().env.HYPERDRIVE;
    if (hyperdrive) {
      return { url: hyperdrive.connectionString, isCloudflare: true };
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

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL or a Cloudflare HYPERDRIVE binding is required',
    );
  }

  return { url: databaseUrl, isCloudflare: true };
}

const localDatabases = new Map<string, ReturnType<typeof drizzle>>();

function getDatabase() {
  const { url: connectionString, isCloudflare } = getDatabaseUrl();

  // Only cache the Pool in local Node.js dev, NEVER across Cloudflare Worker requests
  if (!isCloudflare) {
    const existing = localDatabases.get(connectionString);
    if (existing) return existing;
  }

  const pool = new Pool({
    connectionString,
    // Allow multiple concurrent queries within a single request (e.g., Promise.all)
    max: 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 1000,
  });

  const database = drizzle(pool);

  if (!isCloudflare) {
    localDatabases.set(connectionString, database);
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
