import { z } from 'zod';
import {
  aiConfigDtoSchema,
  deleteAiSchema,
  selectAiConfigSchema,
  SwapAiPrioritySchema,
  testAiSchema,
  upsertAiSchema,
} from './schema';
import { DbOrTx } from './global/types';

export type AiConfigurationRow = z.infer<typeof selectAiConfigSchema>;
export type AiConfigurationDto = z.infer<typeof aiConfigDtoSchema>;

export type UpsertAiConfigurationInput = z.infer<typeof upsertAiSchema>;
export type UpsertAiConfigurationParams = DbOrTx<UpsertAiConfigurationInput>;

export type DeleteAiConfigurationParams = DbOrTx<
  z.infer<typeof deleteAiSchema>
>;
export type SwapAiPriorityParams = DbOrTx<z.infer<typeof SwapAiPrioritySchema>>;
export type TestAiConfigurationParams = DbOrTx<
  z.infer<typeof testAiSchema> & { manageRuntime: boolean }
>;
export type TestAiConfigurationResult = { ok: true; latencyMs: number };
