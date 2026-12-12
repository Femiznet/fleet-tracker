import 'server-only';
import {
  parseDispatchDetailsWithAiPrimary,
  parseUpdateWithAiPrimary,
  processPendingMessages,
} from '../../../packages/features/messages/index';
import { listActiveAiProviders, validateAiEndpoint } from '@fleet/ai';
import { db } from '@fleet/database';

export async function processPendingMessagesWithAi() {
  const providerResult = await listActiveAiProviders({ db });
  if (!providerResult.success) {
    const { code, message, operation, requestId } = providerResult.error;
    throw new Error(
      `${message} (${operation}, ${code}, reference ${requestId})`,
    );
  }
  const providers = providerResult.data;

  return processPendingMessages(
    500,
    (rawText, options) =>
      parseDispatchDetailsWithAiPrimary(
        rawText,
        { providers, validateEndpoint: validateAiEndpoint },
        options,
      ),
    (rawText, messageTimestamp) =>
      parseUpdateWithAiPrimary(
        rawText,
        { providers, validateEndpoint: validateAiEndpoint },
        messageTimestamp,
      ),
  );
}
