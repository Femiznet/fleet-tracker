export function getReturningFromLabel(origin: string | null) {
  const value = origin?.trim();
  return value && !/^(unknown|pending)$/i.test(value) ? value : null;
}
