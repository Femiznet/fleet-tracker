type ErrorRecord = {
  cause?: unknown;
  code?: unknown;
  errors?: unknown;
  message?: unknown;
  name?: unknown;
};

function isRecord(value: unknown): value is ErrorRecord {
  return typeof value === 'object' && value !== null;
}

function safeMessage(message: string): string {
  if (message.startsWith('Failed query:')) {
    return 'Database query failed; SQL and parameters omitted';
  }

  return message.slice(0, 1000);
}

export function logActionFailure(action: string, error: unknown): void {
  const causes: Array<{
    name?: string;
    code?: string;
    message?: string;
  }> = [];
  let current: unknown = error;
  let depth = 0;

  while (isRecord(current) && depth < 5) {
    const message =
      current instanceof Error
        ? current.message
        : typeof current.message === 'string'
          ? current.message
          : undefined;
    const code =
      typeof current.code === 'string' ? current.code : undefined;
    const name =
      current instanceof Error
        ? current.name
        : typeof current.name === 'string'
          ? current.name
          : undefined;

    causes.push({
      ...(name ? { name } : {}),
      ...(code ? { code } : {}),
      ...(message ? { message: safeMessage(message) } : {}),
    });

    if (Array.isArray(current.errors) && current.errors.length > 0) {
      current = current.errors[0];
    } else {
      current = current.cause;
    }
    depth++;
  }

  console.error(
    '[Server Action Failure]',
    JSON.stringify({ action, causes }),
  );
}
