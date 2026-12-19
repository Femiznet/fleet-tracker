import 'server-only';

export {
  aiConfigDtoSchema,
  aiConfigurationIdSchema,
  deleteAiSchema,
  selectAiConfigSchema,
  SwapAiPrioritySchema,
  testAiSchema,
  upsertAiSchema,
} from './schema';

export {
  validateDeleteAiConfigurationId,
  validateSwapAiConfigurationPriority,
  validateTestAiConfiguration,
  validateUpsertAiConfiguration,
} from './validation';

export {
  deleteAiConfiguration,
  listActiveAiProviders,
  listAiConfigurations,
  swapAiConfigurationPriority,
  testAiConfiguration,
  upsertAiConfiguration,
} from './services';

export { fetchAiEndpoint, validateAiEndpoint } from './lib/endpoints';
export type { AiEndpointRuntimeOptions } from './lib/endpoints';

export type {
  AiConfigurationDto,
  AiConfigurationRow,
  DeleteAiConfigurationParams,
  SwapAiPriorityParams,
  TestAiConfigurationParams,
  TestAiConfigurationResult,
  UpsertAiConfigurationInput,
  UpsertAiConfigurationParams,
} from './types';

export type {
  RequestFailure,
  RequestStage,
  ServiceResult,
  ValidationResult,
} from './global/types';
