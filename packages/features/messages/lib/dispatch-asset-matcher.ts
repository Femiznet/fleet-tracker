export interface DispatchAssetCandidate {
  id: string;
  number: string;
  aliases?: string[];
}

export type DispatchAssetMatch =
  { status: 'matched'; id: string } | { status: 'not_found' | 'ambiguous' };

function normalizeAssetNumber(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function getNumericCore(value: string) {
  const numericRuns = value.match(/\d+/g);
  return numericRuns?.length === 1 ? numericRuns[0] : null;
}

function getCandidateNumbers(candidate: DispatchAssetCandidate) {
  return [candidate.number, ...(candidate.aliases ?? [])];
}

function uniqueCandidates(candidates: DispatchAssetCandidate[]) {
  return [
    ...new Map(
      candidates.map((candidate) => [candidate.id, candidate]),
    ).values(),
  ];
}

export function matchDispatchAssetNumber(
  input: string | null,
  candidates: DispatchAssetCandidate[],
): DispatchAssetMatch {
  if (!input?.trim()) return { status: 'not_found' };

  const normalizedInput = normalizeAssetNumber(input);
  const exactMatches = uniqueCandidates(
    candidates.filter((candidate) =>
      getCandidateNumbers(candidate).some(
        (number) => normalizeAssetNumber(number) === normalizedInput,
      ),
    ),
  );

  if (exactMatches.length) {
    return exactMatches.length === 1
      ? { status: 'matched', id: exactMatches[0].id }
      : { status: 'ambiguous' };
  }

  if (!/^\d+$/.test(normalizedInput)) return { status: 'not_found' };

  const numericMatches = uniqueCandidates(
    candidates.filter((candidate) =>
      getCandidateNumbers(candidate).some(
        (number) =>
          !/^\d+$/.test(normalizeAssetNumber(number)) &&
          getNumericCore(number) === normalizedInput,
      ),
    ),
  );

  return numericMatches.length === 1
    ? { status: 'matched', id: numericMatches[0].id }
    : { status: numericMatches.length ? 'ambiguous' : 'not_found' };
}
