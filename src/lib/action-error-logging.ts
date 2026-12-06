import { unstable_rethrow } from 'next/navigation';

type ErrorRecord = {
  cause?: unknown;
  code?: unknown;
  errors?: unknown;
  message?: unknown;
  name?: unknown;
  status?: unknown;
};

type FailureDetails = {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
};

function isRecord(value: unknown): value is ErrorRecord {
  return typeof value === 'object' && value !== null;
}

function safeMessage(message: string): string {
  if (message.startsWith('Failed query:')) {
    return 'Database query failed; SQL and parameters omitted';
  }

  return message
    .replace(
      /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?):\/\/[^\s"'<>]+/gi,
      '[REDACTED DATABASE URL]',
    )
    .replace(
      /\b(https?:\/\/)([^\s/?#:@]+:[^\s/?#@]+)@/gi,
      '$1[REDACTED]@',
    )
    .replace(/\b(https?:\/\/[^\s?#]+)\?[^\s#]*/gi, '$1?[REDACTED]')
    .replace(
      /\bbearer\s+[a-z0-9._~+/-]+=*/gi,
      'Bearer [REDACTED]',
    )
    .replace(
      /(["']?(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret|authorization)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi,
      '$1[REDACTED]',
    )
    .replace(
      /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
      '[REDACTED TOKEN]',
    )
    .slice(0, 1000);
}

function getFailureDetails(error: unknown): FailureDetails[] {
  const causes: FailureDetails[] = [];
  let current: unknown = error;
  let depth = 0;

  while (depth < 5) {
    if (typeof current === 'string') {
      causes.push({ message: safeMessage(current) });
      break;
    }
    if (!isRecord(current)) break;

    const message =
      current instanceof Error
        ? current.message
        : typeof current.message === 'string'
          ? current.message
          : undefined;
    const code =
      typeof current.code === 'string' ? current.code : undefined;
    const status =
      typeof current.status === 'number' ? current.status : undefined;
    const name =
      current instanceof Error
        ? current.name
        : typeof current.name === 'string'
          ? current.name
          : undefined;

    causes.push({
      ...(name ? { name } : {}),
      ...(code ? { code } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(message ? { message: safeMessage(message) } : {}),
    });

    if (Array.isArray(current.errors) && current.errors.length > 0) {
      current = current.errors[0];
    } else {
      current = current.cause;
    }
    depth++;
  }

  return causes;
}

function logFailure(
  label: string,
  field: 'action' | 'context',
  value: string,
  error: unknown,
): void {
  console.error(
    label,
    JSON.stringify({ [field]: value, causes: getFailureDetails(error) }),
  );
}

export function logActionFailure(action: string, error: unknown): void {
  unstable_rethrow(error);
  logFailure('[Server Action Failure]', 'action', action, error);
}

export function logApplicationFailure(
  context: string,
  error: unknown,
): void {
  unstable_rethrow(error);
  logFailure('[Application Failure]', 'context', context, error);
}
