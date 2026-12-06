export interface DbErrorInfo {
  message: string;
  field?: string;
  code?: string;
}

/**
 * Formats a PostgreSQL/drizzle database error into a clean, client-friendly
 * error info object. Detects common constraint violations (unique, not-null,
 * check) and extracts the offending field name where possible.
 */
export function formatDbError(error: unknown): DbErrorInfo {
  const pgError = extractPgError(error);
  const topMessage =
    error instanceof Error ? error.message : String(error);

  console.error(
    '[Database Error]:',
    JSON.stringify({
      topMessage: topMessage.startsWith('Failed query:')
        ? 'Database query failed; SQL and parameters omitted'
        : topMessage,
      pgMessage: pgError?.message,
      pgCode: pgError?.code,
      pgDetail: pgError?.detail,
      pgHint: pgError?.hint,
      stack:
        error instanceof Error && !topMessage.startsWith('Failed query:')
          ? error.stack
          : undefined,
    }),
  );

  if (!pgError) {
    return { message: 'An unexpected database error occurred' };
  }

  const code = pgError.code as string | undefined;
  const detail = pgError.detail as string | undefined;
  const message = pgError.message as string | undefined;

  if (code === '23505') {
    const fieldMatch = (detail || message || '').match(/Key \(([^)]+)\)/);
    const field = fieldMatch ? fieldMatch[1] : 'field';
    return {
      message: `${field.charAt(0).toUpperCase() + field.slice(1)} already exists`,
      field,
      code,
    };
  }

  if (code === '23502') {
    return { message: 'A required field is missing', code };
  }

  if (code === '23503') {
    const fieldMatch = (detail || '').match(/Key \(([^)]+)\)/);
    const field = fieldMatch ? fieldMatch[1] : 'referenced record';
    return {
      message: `Invalid ${field}: matching record does not exist`,
      ...(fieldMatch ? { field } : {}),
      code,
    };
  }

  if (code === '23514') {
    return { message: 'One or more values failed validation rules', code };
  }

  if (code === '22P02') {
    return { message: 'Invalid ID or data format provided', code };
  }

  if (code === 'P0001') {
    return {
      message: message || 'Operation could not be completed',
      code,
    };
  }

  return {
    message: 'An unexpected database error occurred',
    ...(code ? { code } : {}),
  };
}

function extractPgError(error: unknown): Record<string, unknown> | null {
  let current: unknown = error;
  let depth = 0;

  while (current && typeof current === 'object' && depth < 5) {
    const err = current as Record<string, unknown>;

    // Return immediately if we hit an error with a Postgres/Node error code (e.g., '42P01', 'ECONNREFUSED')
    if (err.code) {
      return err;
    }

    // Handle AggregateError (common with pg connection failures on Workers)
    if (Array.isArray(err.errors) && err.errors.length > 0) {
      current = err.errors[0];
      depth++;
      continue;
    }

    current = err.cause;
    depth++;
  }

  // Fallback: return the deepest cause message if no .code existed
  if (error && typeof error === 'object') {
    const rootCause = (error as Record<string, unknown>).cause;
    if (rootCause && typeof rootCause === 'object') {
      return rootCause as Record<string, unknown>;
    }
  }

  return null;
}

