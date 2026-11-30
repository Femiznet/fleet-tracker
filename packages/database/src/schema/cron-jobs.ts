import { boolean, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const cronJobNameEnum = pgEnum('cron_job_name', [
  'sync-locations',
  'process-messages',
]);

export const cronJobs = pgTable('cron_jobs', {
  name: cronJobNameEnum().primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedBy: text('updated_by'),
});

export type CronJobName = (typeof cronJobNameEnum.enumValues)[number];
