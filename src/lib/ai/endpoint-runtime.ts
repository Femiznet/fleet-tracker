import { getCloudflareContext } from '@opennextjs/cloudflare';

export function usesManagedAiEndpointEgress() {
  try {
    return Boolean(getCloudflareContext().env);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes(
        '`getCloudflareContext` has been called without having called `initOpenNextCloudflareForDev`',
      )
    ) {
      return false;
    }

    throw error;
  }
}
