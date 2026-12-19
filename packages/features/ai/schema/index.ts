import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { aiConfigurations } from './table';

export const selectAiConfigSchema = createSelectSchema(aiConfigurations);
export const aiConfigDtoSchema = selectAiConfigSchema
  .omit({
    encryptedApiKey: true,
  })
  .extend({
    hasKey: z.boolean(),
    keyHint: z.string(),
  })
  .partial({
    createdAt: true,
    updatedAt: true,
  });

export const aiConfigurationIdSchema = z.number().int().positive();

const apiKeySchema = z.string().trim().min(1).max(2048);

const endpointUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .url()
  .refine((value) => value.toLowerCase().startsWith('https://'), {
    message: 'Endpoint URL must use HTTPS',
  });

export const upsertAiSchema = z
  .object({
    id: aiConfigurationIdSchema.optional(),
    provider: z.string().trim().min(1).max(100),
    model: z.string().trim().min(1).max(200),
    endpointUrl: endpointUrlSchema,
    apiKey: apiKeySchema.optional(),
    priority: z.number().int().min(1).optional(),
    active: z.boolean(),
  })
  .strict();

export const deleteAiSchema = z
  .object({
    id: aiConfigurationIdSchema,
  })
  .strict();

export const SwapAiPrioritySchema = z
  .object({
    id: aiConfigurationIdSchema,
    direction: z.enum(['up', 'down']),
  })
  .strict();

export const testAiSchema = z.union([
  z
    .object({
      id: aiConfigurationIdSchema,
      endpointUrl: endpointUrlSchema.optional(),
      model: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  z
    .object({
      endpointUrl: endpointUrlSchema,
      model: z.string().trim().min(1).max(200),
      apiKey: apiKeySchema,
    })
    .strict(),
]);
