export interface DispatchAssetCandidate {
  id: string;
  number: string;
}

export type DispatchAssetMatch =
  { status: 'matched'; id: string } | { status: 'not_found' | 'ambiguous' };

function normalizeAssetNumber(value: string) {
  return value.trim().toUpperCase();
}

function getNumericCore(value: string) {
  const numericRuns = value.match(/\d+/g);
  return numericRuns?.length === 1 ? numericRuns[0] : null;
}

export function matchDispatchAssetNumber(
  input: string | null,
  candidates: DispatchAssetCandidate[],
): DispatchAssetMatch {
  if (!input?.trim()) return { status: 'not_found' };

  const normalizedInput = normalizeAssetNumber(input);
  const exactMatches = candidates.filter(
    (candidate) => normalizeAssetNumber(candidate.number) === normalizedInput,
  );

  if (exactMatches.length) {
    return exactMatches.length === 1
      ? { status: 'matched', id: exactMatches[0].id }
      : { status: 'ambiguous' };
  }

  if (!/^\d+$/.test(normalizedInput)) return { status: 'not_found' };

  const numericMatches = candidates.filter(
    (candidate) =>
      !/^\d+$/.test(normalizeAssetNumber(candidate.number)) &&
      getNumericCore(candidate.number) === normalizedInput,
  );

  return numericMatches.length === 1
    ? { status: 'matched', id: numericMatches[0].id }
    : { status: numericMatches.length ? 'ambiguous' : 'not_found' };
}
