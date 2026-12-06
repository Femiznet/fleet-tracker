import { asc, eq, max, sql } from 'drizzle-orm';
import { db, type DbTransaction } from '@fleet/database';
import { aiConfigurations } from '@fleet/database/schema';
import type {
  AiDispatchProviderConfiguration,
  AiUpdateProviderConfiguration,
} from '@/generated/messages-feature';
import { decryptAiApiKey, encryptAiApiKey } from './ai-configuration-crypto';

export type AiConfigurationDto = {
  id: number;
  provider: string;
  model: string;
  endpointUrl: string;
  priority: number;
  active: boolean;
  hasKey: boolean;
  keyHint: string;
};

export type UpsertAiConfigurationInput = {
  id?: number;
  provider: string;
  model: string;
  endpointUrl: string;
  apiKey?: string;
  priority?: number;
  active: boolean;
};

const PRIORITY_LOCK_ID = 8241937601;

async function lockAiConfigurationPriorities(tx: DbTransaction) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_LOCK_ID})`);
}

async function normalizePriorities(tx: DbTransaction) {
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

function toDto(row: typeof aiConfigurations.$inferSelect): AiConfigurationDto {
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

export async function listAiConfigurationDtos(): Promise<AiConfigurationDto[]> {
  const rows = await db
    .select()
    .from(aiConfigurations)
    .orderBy(asc(aiConfigurations.priority), asc(aiConfigurations.id));
  return rows.map(toDto);
}

async function listActiveAiProviderConfigurations() {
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

export async function listActiveAiUpdateProviderConfigurations(): Promise<
  AiUpdateProviderConfiguration[]
> {
  return listActiveAiProviderConfigurations();
}

export async function listActiveAiDispatchProviderConfigurations(): Promise<
  AiDispatchProviderConfiguration[]
> {
  return listActiveAiProviderConfigurations();
}

export async function upsertAiConfigurationRecord(
  input: UpsertAiConfigurationInput,
) {
  const id = await db.transaction(async (tx) => {
    await lockAiConfigurationPriorities(tx);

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

      if (input.priority !== undefined) await normalizePriorities(tx);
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
  return row ? toDto(row) : null;
}

export async function deleteAiConfigurationRecord(id: number) {
  return db.transaction(async (tx) => {
    await lockAiConfigurationPriorities(tx);
    const [deleted] = await tx
      .delete(aiConfigurations)
      .where(eq(aiConfigurations.id, id))
      .returning({ id: aiConfigurations.id });

    if (deleted) await normalizePriorities(tx);
    return deleted ?? null;
  });
}

export async function swapAiConfigurationPriorityRecord(
  id: number,
  direction: 'up' | 'down',
) {
  await db.transaction(async (tx) => {
    await lockAiConfigurationPriorities(tx);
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

  return listAiConfigurationDtos();
}
