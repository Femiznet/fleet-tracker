import { NextResponse } from 'next/server';
import { authenticatedApiError } from '@/lib/supabase/auth';

export async function GET() {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  return NextResponse.json({}, { status: 404 });
}
