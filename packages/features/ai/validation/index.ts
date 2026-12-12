import { validateWithZod } from '../global/validate';
import {
  deleteAiSchema,
  SwapAiPrioritySchema,
  testAiSchema,
  upsertAiSchema,
} from '../schema';

export function validateUpsertAiConfiguration(data: unknown) {
  return validateWithZod({
    schema: upsertAiSchema,
    data,
    operation: 'ai.configuration.upsert',
  });
}

export function validateDeleteAiConfigurationId(id: unknown) {
  return validateWithZod({
    schema: deleteAiSchema,
    data: { id },
    operation: 'ai.configuration.delete',
  });
}

export function validateSwapAiConfigurationPriority(data: unknown) {
  return validateWithZod({
    schema: SwapAiPrioritySchema,
    data,
    operation: 'ai.configuration.priority.swap',
  });
}

export function validateTestAiConfiguration(data: unknown) {
  return validateWithZod({
    schema: testAiSchema,
    data,
    operation: 'ai.configuration.test',
  });
}
