import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

// 1. Load the environment variables from your .env file
dotenv.config({
  path: '.env.local',
});

const databaseUrl =
  process.env.ENVIRONMENT === 'development'
    ? process.env.DEV_DATABASE_URL
    : process.env.ENVIRONMENT === 'preview'
      ? process.env.PREVIEW_DATABASE_URL
      : process.env.ENVIRONMENT === 'production'
        ? process.env.DATABASE_URL
        : null;

if (!databaseUrl)
  throw new Error('No database url provided for drizzle configuration');

export default defineConfig({
  schema: './packages/database/src/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: databaseUrl,
  },
});
