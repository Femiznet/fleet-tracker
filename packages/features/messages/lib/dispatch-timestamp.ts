const lagosTimeZone = 'Africa/Lagos';

function getDateTimeParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: lagosTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  return Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  ) as Record<string, string>;
}

export function dispatchTimestampForReceivedDay(
  dateOut: string | null,
  timeOut: string | null,
  receivedAt: Date | null,
): Date | null {
  if (!dateOut || !timeOut || !receivedAt) return null;

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOut);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeOut);
  if (!dateMatch || !timeMatch) return null;

  const [, year, month, day] = dateMatch;
  const [, hour, minute] = timeMatch;
  const receivedParts = getDateTimeParts(receivedAt);
  if (
    `${year}-${month}-${day}` !==
    `${receivedParts.year}-${receivedParts.month}-${receivedParts.day}`
  ) {
    return null;
  }

  const wallTimeAsUtc = new Date(`${dateOut}T${timeOut}:00.000Z`);
  if (
    Number.isNaN(wallTimeAsUtc.getTime()) ||
    wallTimeAsUtc.toISOString().slice(0, 16) !== `${dateOut}T${timeOut}`
  ) {
    return null;
  }

  const localParts = getDateTimeParts(wallTimeAsUtc);
  const localTimeAsUtc = Date.UTC(
    Number(localParts.year),
    Number(localParts.month) - 1,
    Number(localParts.day),
    Number(localParts.hour),
    Number(localParts.minute),
    Number(localParts.second),
  );
  const offset = localTimeAsUtc - wallTimeAsUtc.getTime();
  const dispatchAt = new Date(wallTimeAsUtc.getTime() - offset);
  const dispatchParts = getDateTimeParts(dispatchAt);

  if (
    dispatchParts.year !== year ||
    dispatchParts.month !== month ||
    dispatchParts.day !== day ||
    dispatchParts.hour !== hour ||
    dispatchParts.minute !== minute
  ) {
    return null;
  }

  return dispatchAt;
}
