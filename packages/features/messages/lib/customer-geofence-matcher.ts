import type {
  DispatchCustomerCandidate,
  WhatsAppDispatchMode,
} from '@fleet/database/schema';

export type CustomerGeofenceCandidate = DispatchCustomerCandidate & {
  whatsappDispatchMode?: WhatsAppDispatchMode;
};

export type CustomerGeofenceMatch =
  | {
      status: 'matched';
      matchType: 'exact' | 'prefix';
      candidate: CustomerGeofenceCandidate;
    }
  | { status: 'ambiguous'; candidates: CustomerGeofenceCandidate[] }
  | { status: 'not_found' };

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function matchCandidates(
  candidates: CustomerGeofenceCandidate[],
  matchType: 'exact' | 'prefix',
): CustomerGeofenceMatch {
  if (candidates.length === 1) {
    return { status: 'matched', matchType, candidate: candidates[0] };
  }
  return { status: 'ambiguous', candidates };
}

export function matchCustomerGeofence(
  input: string,
  candidates: CustomerGeofenceCandidate[],
): CustomerGeofenceMatch {
  const normalizedInput = normalize(input);
  if (!normalizedInput) return { status: 'not_found' };

  const exactMatches = candidates.filter(
    (candidate) => normalize(candidate.geofenceName) === normalizedInput,
  );
  if (exactMatches.length > 0) {
    return matchCandidates(exactMatches, 'exact');
  }

  const inputTokens = normalizedInput.split(' ');
  if (inputTokens.some((token) => token.length < 3)) {
    return { status: 'not_found' };
  }

  const prefixMatches = candidates.filter((candidate) => {
    const candidateTokens = normalize(candidate.geofenceName).split(' ');
    return (
      inputTokens.length <= candidateTokens.length &&
      inputTokens.every((token, index) =>
        candidateTokens[index].startsWith(token),
      )
    );
  });
  if (prefixMatches.length > 0) {
    return matchCandidates(prefixMatches, 'prefix');
  }

  return { status: 'not_found' };
}
