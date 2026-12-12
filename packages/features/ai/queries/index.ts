import { asc, eq, max, sql } from 'drizzle-orm';
import { aiConfigurations } from '../schema/table';
import { decryptAiApiKey, encryptAiApiKey } from '../lib/encryptions';
import type {
  AiConfigurationDto,
  DeleteAiConfigurationParams,
  SwapAiPriorityParams,
  UpsertAiConfigurationParams,
} from '../types';
import { DbOrTx } from '../global/types';

const PRIORITY_LOCK_ID = 8241937601;

async function lockAiConfigurationPriorities({ db }: DbOrTx) {
  await db.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_LOCK_ID})`);
}

async function normalizePriorities({ db: tx }: DbOrTx) {
  const rows = await tx
    .select({ id: aiConfigurations.id })
    .from(aiConfigurations)
    .orderBy(asc(aiConfigurations.priority), asc(aiConfigurations.id));

  for (const [index, row] of rows.entries()) {
    await tx
      .update(aiConfigurations)
      .set({ priority: index + 1 })
      .where(eq(aiConfigurations.id, row.id));
  }
}

function toDto({
  row,
}: {
  row: typeof aiConfigurations.$inferSelect;
}): AiConfigurationDto {
  const apiKey = decryptAiApiKey(row.encryptedApiKey);
  return {
    id: row.id,
    provider: row.provider,
    model: row.model,
    endpointUrl: row.endpointUrl,
    priority: row.priority,
    active: row.active,
    hasKey: true,
    keyHint: `••••${apiKey.slice(-4)}`,
  };
}

async function listAiConfigurationDtos({
  db,
}: DbOrTx): Promise<AiConfigurationDto[]> {
  const rows = await db
    .select()
    .from(aiConfigurations)
    .orderBy(asc(aiConfigurations.priority), asc(aiConfigurations.id));
  return rows.map((row) => toDto({ row }));
}

export function listAiConfigurationRecords({ db }: DbOrTx) {
  return listAiConfigurationDtos({ db });
}

export async function getAiConfigurationTestCredentials({
  db,
  id,
}: DbOrTx<{ id: number }>) {
  const [configuration] = await db
    .select({
      endpointUrl: aiConfigurations.endpointUrl,
      model: aiConfigurations.model,
      encryptedApiKey: aiConfigurations.encryptedApiKey,
    })
    .from(aiConfigurations)
    .where(eq(aiConfigurations.id, id))
    .limit(1);

  return configuration ?? null;
}

export async function listActiveAiProviderConfigurations({ db }: DbOrTx) {
  const rows = await db
    .select({
      provider: aiConfigurations.provider,
      model: aiConfigurations.model,
      endpointUrl: aiConfigurations.endpointUrl,
      encryptedApiKey: aiConfigurations.encryptedApiKey,
    })
    .from(aiConfigurations)
    .where(eq(aiConfigurations.active, true))
    .orderBy(asc(aiConfigurations.priority), asc(aiConfigurations.id));

  return rows.map(({ encryptedApiKey, ...configuration }) => ({
    ...configuration,
    apiKey: decryptAiApiKey(encryptedApiKey),
  }));
}

export async function upsertAiConfigurationRecord({
  db,
  ...input
}: UpsertAiConfigurationParams) {
  const id = await db.transaction(async (tx) => {
    await lockAiConfigurationPriorities({ db: tx });

    if (input.id !== undefined) {
      const [existing] = await tx
        .select({ id: aiConfigurations.id })
        .from(aiConfigurations)
        .where(eq(aiConfigurations.id, input.id))
        .limit(1);
      if (!existing) return null;

      await tx
        .update(aiConfigurations)
        .set({
          provider: input.provider,
          model: input.model,
          endpointUrl: input.endpointUrl,
          ...(input.apiKey
            ? { encryptedApiKey: encryptAiApiKey(input.apiKey) }
            : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          active: input.active,
          updatedAt: new Date(),
        })
        .where(eq(aiConfigurations.id, input.id));

      if (input.priority !== undefined) await normalizePriorities({ db: tx });
      return input.id;
    }

    if (!input.apiKey) return null;

    const [maxPriority] = await tx
      .select({ value: max(aiConfigurations.priority) })
      .from(aiConfigurations);
    const [created] = await tx
      .insert(aiConfigurations)
      .values({
        provider: input.provider,
        model: input.model,
        endpointUrl: input.endpointUrl,
        encryptedApiKey: encryptAiApiKey(input.apiKey),
        priority: (maxPriority?.value ?? 0) + 1,
        active: input.active,
      })
      .returning({ id: aiConfigurations.id });

    return created?.id ?? null;
  });

  if (id === null) return null;
  const [row] = await db
    .select()
    .from(aiConfigurations)
    .where(eq(aiConfigurations.id, id))
    .limit(1);
  return row ? toDto({ row }) : null;
}

export async function deleteAiConfigurationRecord({
  db,
  id,
}: DeleteAiConfigurationParams) {
  return db.transaction(async (tx) => {
    await lockAiConfigurationPriorities({ db: tx });
    const [deleted] = await tx
      .delete(aiConfigurations)
      .where(eq(aiConfigurations.id, id))
      .returning({ id: aiConfigurations.id });

    if (deleted) await normalizePriorities({ db: tx });
    return deleted ?? null;
  });
}

export async function swapAiConfigurationPriorityRecord({
  id,
  direction,
  db,
}: SwapAiPriorityParams) {
  await db.transaction(async (tx) => {
    await lockAiConfigurationPriorities({ db: tx });
    const rows = await tx
      .select({ id: aiConfigurations.id })
      .from(aiConfigurations)
      .orderBy(asc(aiConfigurations.priority), asc(aiConfigurations.id));
    const currentIndex = rows.findIndex((row) => row.id === id);
    const targetIndex = currentIndex + (direction === 'up' ? -1 : 1);
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= rows.length) {
      return;
    }

    const reordered = [...rows];
    [reordered[currentIndex], reordered[targetIndex]] = [
      reordered[targetIndex],
      reordered[currentIndex],
    ];

    for (const [index, row] of reordered.entries()) {
      await tx
        .update(aiConfigurations)
        .set({ priority: index + 1 })
        .where(eq(aiConfigurations.id, row.id));
    }
  });

  return listAiConfigurationDtos({ db });
}
