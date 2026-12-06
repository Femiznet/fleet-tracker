import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

// 1. Load the environment variables from your .env file
dotenv.config({
  path: '.env.local',
});

const database_url = process.env.MODE === 'dev' &&
  process.env.ENVIRONMENT === 'development' ?
  process.env.DEV_DATABASE_URL : process.env.DATABASE_URL

export default defineConfig({
  schema: './packages/database/src/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: database_url!,
  },
});
