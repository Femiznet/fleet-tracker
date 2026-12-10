import 'server-only';
import {
  parseDispatchDetailsWithAiPrimary,
  parseUpdateWithAiPrimary,
  processPendingMessages,
} from '../../../packages/features/messages/index';
import { validateAiEndpoint } from '../ai-configuration/ai-configuration-endpoint';
import {
  listActiveAiDispatchProviderConfigurations,
  listActiveAiUpdateProviderConfigurations,
} from '../ai-configuration/ai-configuration-store';

export async function processPendingMessagesWithAi() {
  const [dispatchProviders, updateProviders] = await Promise.all([
    listActiveAiDispatchProviderConfigurations(),
    listActiveAiUpdateProviderConfigurations(),
  ]);

  return processPendingMessages(
    500,
    (rawText, options) =>
      parseDispatchDetailsWithAiPrimary(
        rawText,
        { providers: dispatchProviders, validateEndpoint: validateAiEndpoint },
        options,
      ),
    (rawText, messageTimestamp) =>
      parseUpdateWithAiPrimary(
        rawText,
        { providers: updateProviders, validateEndpoint: validateAiEndpoint },
        messageTimestamp,
      ),
  );
}
