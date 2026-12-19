import { randomUUID } from 'node:crypto';
import type { RequestFailure, RequestStage, ServiceResult } from './types';

type RequestFailureInput = Omit<RequestFailure, 'requestId'> & {
  requestId?: string;
};

export function createRequestFailure({
  requestId = randomUUID(),
  ...failure
}: RequestFailureInput): { success: false; error: RequestFailure } {
  return {
    success: false,
    error: { ...failure, requestId },
  };
}

export function reportUnexpectedFailure<T>({
  operation,
  stage,
  code,
  message,
  error,
}: {
  operation: string;
  stage: RequestStage;
  code: string;
  message: string;
  error: unknown;
}): ServiceResult<T> {
  const requestId = randomUUID();
  const errorDetails =
    error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : { thrownType: typeof error };

  console.error(
    '[ai] operation failed',
    { component: 'ai', operation, stage, code, requestId, ...errorDetails },
    error,
  );

  return createRequestFailure({
    operation,
    stage,
    code,
    message,
    requestId,
  });
}
