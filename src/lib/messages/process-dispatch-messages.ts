import 'server-only';
import {
  parseDispatchDetailsWithAiPrimary,
  parseUpdateWithAiPrimary,
  processPendingMessages,
} from '../../../packages/features/messages/index';
import { fetchAiEndpoint, listActiveAiProviders } from '@fleet/ai';
import { db } from '@fleet/database';
import { usesManagedAiEndpointEgress } from '../ai/endpoint-runtime';

export async function processPendingMessagesWithAi() {
  const providerResult = await listActiveAiProviders({ db });
  if (!providerResult.success) {
    const { code, message, operation, requestId } = providerResult.error;
    throw new Error(
      `${message} (${operation}, ${code}, reference ${requestId})`,
    );
  }
  const providers = providerResult.data;
  const manageRuntime = usesManagedAiEndpointEgress();

  return processPendingMessages(
    500,
    (rawText, options) =>
      parseDispatchDetailsWithAiPrimary(
        rawText,
        {
          providers,
          requestEndpoint: (endpointUrl, init) =>
            fetchAiEndpoint(endpointUrl, init, { manageRuntime }),
        },
        options,
      ),
    (rawText, messageTimestamp) =>
      parseUpdateWithAiPrimary(
        rawText,
        {
          providers,
          requestEndpoint: (endpointUrl, init) =>
            fetchAiEndpoint(endpointUrl, init, { manageRuntime }),
        },
        messageTimestamp,
      ),
  );
}
