import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const type = requestUrl.searchParams.get('type');

  if (!tokenHash || type !== 'invite') {
    return NextResponse.redirect(new URL('/login?error=invite', request.url));
  }

  const supabase = await createSupabaseServerClient({ writableCookies: true });
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'invite',
  });
  if (error) {
    console.error('Supabase invitation verification failed:', error.message);
    return NextResponse.redirect(new URL('/login?error=invite', request.url));
  }

  return NextResponse.redirect(new URL('/set-password', request.url));
}
