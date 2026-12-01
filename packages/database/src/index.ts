import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

const database_url = process.env.MODE === 'dev' ?
  process.env.DEV_DATABASE_URL : process.env.DATABASE_URL


const pool = new Pool({
  connectionString: database_url,
  max: 1,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 10_000,
});

export const db = drizzle(pool);

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function dbtx(tx?: DbTransaction) {
  return tx ?? db;
}
