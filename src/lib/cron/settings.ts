import { eq } from 'drizzle-orm';
import { db } from '@fleet/database';
import { cronJobs, type CronJobName } from '@fleet/database/schema';

const cronJobNames: CronJobName[] = ['sync-locations', 'process-messages'];

async function ensureCronJobSettings() {
  await db
    .insert(cronJobs)
    .values(cronJobNames.map((name) => ({ name })))
    .onConflictDoNothing();
}

export async function listCronJobSettings() {
  await ensureCronJobSettings();

  const rows = await db.select().from(cronJobs);
  return rows.map((row) => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function setCronJobEnabled(
  name: CronJobName,
  enabled: boolean,
  updatedBy: string,
) {
  await ensureCronJobSettings();
  const [updated] = await db
    .update(cronJobs)
    .set({ enabled, updatedAt: new Date(), updatedBy })
    .where(eq(cronJobs.name, name))
    .returning();

  if (!updated) {
    throw new Error(`Cron job setting is missing: ${name}`);
  }

  return {
    ...updated,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function isCronJobEnabled(name: CronJobName): Promise<boolean> {
  await ensureCronJobSettings();
  const [job] = await db
    .select({ enabled: cronJobs.enabled })
    .from(cronJobs)
    .where(eq(cronJobs.name, name))
    .limit(1);

  if (!job) {
    throw new Error(
      `Cron job setting is missing: ${name}. Run the latest Drizzle migrations.`,
    );
  }

  return job.enabled;
}
