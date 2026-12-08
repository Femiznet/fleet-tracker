import { NextResponse } from 'next/server';
import { logApplicationFailure } from '@/lib/logging/action-error-logging';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function getSafeNextPath(value: string | null, baseUrl: string): string {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return '/';
  }

  const nextUrl = new URL(value, baseUrl);
  return nextUrl.origin === baseUrl
    ? `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
    : '/';
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');

  if (!code) {
    return NextResponse.redirect(new URL('/login?error=invite', request.url));
  }

  const supabase = await createSupabaseServerClient({ writableCookies: true });
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    logApplicationFailure('Supabase auth callback', error);
    return NextResponse.redirect(new URL('/login?error=invite', request.url));
  }

  return NextResponse.redirect(
    new URL(
      getSafeNextPath(requestUrl.searchParams.get('next'), requestUrl.origin),
      request.url,
    ),
  );
}
