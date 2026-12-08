import { NextResponse } from 'next/server';
import { unstable_rethrow } from 'next/navigation';
import { getApiErrorInfo } from '@/lib/api/api-errors';
import { logActionFailure } from '@/lib/logging/action-error-logging';
import type { ApiErrorInfo } from '@/lib/api/api-errors';

export type MovementActionError = ApiErrorInfo & {
  status: number;
  requiresOverride?: boolean;
};

function getExplicitStatus(error: unknown): number | undefined {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('status' in error) ||
    typeof error.status !== 'number' ||
    !Number.isInteger(error.status) ||
    error.status < 400 ||
    error.status > 599
  ) {
    return undefined;
  }

  return error.status;
}

export function getMovementActionError(
  error: unknown,
  fallback: string,
  includeOverrideFlag = false,
): MovementActionError {
  unstable_rethrow(error);
  const info = getApiErrorInfo(error, fallback);
  const requiresOverride = info.error.includes('Use manual override');
  const explicitStatus = getExplicitStatus(error);
  let status = explicitStatus ?? 500;
  if (requiresOverride || info.code === '23505') {
    status = 409;
  } else if (
    explicitStatus === undefined &&
    ['P0001', '22P02', '23503', '23514'].includes(info.code ?? '')
  ) {
    status = 400;
  }

  if (status >= 500) {
    logActionFailure(fallback, error);
  }

  return {
    ...info,
    error: status >= 500 ? fallback : info.error,
    status,
    ...(includeOverrideFlag || requiresOverride ? { requiresOverride } : {}),
  };
}

export function movementApiErrorResponse(
  error: unknown,
  fallback: string,
  includeOverrideFlag = false,
) {
  const { status, ...body } = getMovementActionError(
    error,
    fallback,
    includeOverrideFlag,
  );
  return NextResponse.json(body, { status });
}
