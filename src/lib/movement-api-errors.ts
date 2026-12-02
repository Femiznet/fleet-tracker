import { NextResponse } from 'next/server';
import { getApiErrorInfo } from '@/lib/api-errors';
import type { ApiErrorInfo } from '@/lib/api-errors';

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

  return {
    ...info,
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
