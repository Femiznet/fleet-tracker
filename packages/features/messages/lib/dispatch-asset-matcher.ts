export interface DispatchAssetCandidate {
  id: string;
  number: string;
}

export type DispatchAssetMatch =
  { status: 'matched'; id: string } | { status: 'not_found' | 'ambiguous' };

function normalizeAssetNumber(value: string) {
  return value.trim().toUpperCase();
}

export function matchDispatchAssetNumber(
  input: string | null,
  candidates: DispatchAssetCandidate[],
): DispatchAssetMatch {
  if (!input?.trim()) return { status: 'not_found' };

  const normalizedInput = normalizeAssetNumber(input);
  const matches = candidates.filter(
    (candidate) => normalizeAssetNumber(candidate.number) === normalizedInput,
  );

  if (matches.length === 1) {
    return { status: 'matched', id: matches[0].id };
  }

  return { status: matches.length ? 'ambiguous' : 'not_found' };
}
