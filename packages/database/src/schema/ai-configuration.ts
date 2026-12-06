import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

export const aiConfigurations = pgTable('ai_configurations', {
  id: serial('id').primaryKey(),
  endpointUrl: varchar('endpoint_url', { length: 500 }).notNull(),
  provider: varchar('provider', { length: 100 }).notNull(),
  model: varchar('model', { length: 200 }).notNull(),
  encryptedApiKey: text('encrypted_api_key').notNull(),
  priority: integer('priority').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});
