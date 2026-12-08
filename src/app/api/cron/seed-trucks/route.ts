// app/api/cron/seed-trucks/route.ts
import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api/api-errors';
import { cronAuthorizationError } from '@/lib/cron/cron-auth';
import { seedTrucksFromHclTracker } from '@/lib/cron/seed-trucks';
import {
  trucksFeatureAvailable,
  trucksFeatureUnavailableResponse,
} from '@/generated/trucks-feature';

export async function GET(request: Request) {
  const authorizationError = cronAuthorizationError(request);
  if (authorizationError) return authorizationError;

  if (!trucksFeatureAvailable) {
    return NextResponse.json(trucksFeatureUnavailableResponse, {
      status: 503,
    });
  }

  try {
    const seededCount = await seedTrucksFromHclTracker();
    return NextResponse.json({ seededCount });
  } catch (error) {
    return apiErrorResponse(error, 'Failed to seed trucks');
  }
}
