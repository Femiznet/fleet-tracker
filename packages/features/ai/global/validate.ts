import { z } from 'zod';
import { createRequestFailure, reportUnexpectedFailure } from './errors';
import type {
  ServiceResult,
  ValidateParams,
  ValidationResult,
  WithQueryParams,
} from './types';

export function validateWithZod<T extends z.ZodType>({
  schema,
  data,
  operation,
}: ValidateParams<T>): ValidationResult<z.infer<T>> {
  const result = schema.safeParse(data);

  if (!result.success) {
    return createRequestFailure({
      operation,
      stage: 'validation',
      code: 'INVALID_INPUT',
      message: 'Input validation failed',
      details: z.treeifyError(result.error),
    });
  }

  return {
    success: true,
    data: result.data,
  };
}

export async function withQuery<TResult>({
  query,
  operation,
}: WithQueryParams<TResult>): Promise<ServiceResult<TResult>> {
  try {
    const data = await query();
    return { success: true, data };
  } catch (error) {
    return reportUnexpectedFailure<TResult>({
      operation,
      stage: 'query',
      code: 'QUERY_FAILED',
      message: 'The database operation failed. Check the server logs.',
      error,
    });
  }
}
