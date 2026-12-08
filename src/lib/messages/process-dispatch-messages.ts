import 'server-only';
import {
  parseDispatchDetailsWithAiPrimary,
  processPendingMessages,
} from '../../../packages/features/messages/index';
import { validateAiEndpoint } from '../ai-configuration/ai-configuration-endpoint';
import { listActiveAiDispatchProviderConfigurations } from '../ai-configuration/ai-configuration-store';

export async function processDispatchMessagesWithAi() {
  const providers = await listActiveAiDispatchProviderConfigurations();

  return processPendingMessages(500, (rawText, options) =>
    parseDispatchDetailsWithAiPrimary(
      rawText,
      { providers, validateEndpoint: validateAiEndpoint },
      options,
    ),
  );
}
