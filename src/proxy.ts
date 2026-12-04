import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseConfig } from '@/lib/supabase/config';
import {
  isCloudflareTestAuthEnabled,
  isLocalTestAuthRequest,
  verifyLocalTestSession,
} from '@/lib/supabase/local-test-auth';

function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname.startsWith('/auth/') ||
    pathname === '/api/messages' ||
    pathname.startsWith('/api/cron/')
  );
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const host = request.headers.get('host');
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (isCloudflareTestAuthEnabled()) {
    if (!isLocalTestAuthRequest(host, forwardedHost)) {
      return new Response(null, { status: 404 });
    }

    if (
      pathname.startsWith('/auth/') ||
      pathname === '/auth' ||
      pathname === '/set-password'
    ) {
      return new Response(null, { status: 404 });
    }
  }

  if (isPublicPath(pathname)) return NextResponse.next();

  if (isLocalTestAuthRequest(host, forwardedHost)) {
    const localUser = await verifyLocalTestSession(
      request.cookies.get('fleet_local_test_session')?.value,
      host,
      forwardedHost,
    );
    if (localUser) return NextResponse.next({ request });

    if (pathname.startsWith('/api/')) {
      return Response.json(
        { error: 'Authentication is required' },
        { status: 401 },
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    loginUrl.searchParams.set(
      'next',
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
    );
    return NextResponse.redirect(loginUrl);
  }

  const { url, publishableKey } = getSupabaseConfig();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  if (
    error &&
    (error.name === 'AuthRetryableFetchError' ||
      (typeof error.status === 'number' && error.status >= 500))
  ) {
    console.error('Supabase session verification failed:', error.message);
    if (pathname.startsWith('/api/')) {
      return Response.json(
        { error: 'Authentication service is unavailable' },
        { status: 503 },
      );
    }

    return new Response('Authentication service is unavailable', {
      status: 503,
    });
  }

  if (!data.user) {
    if (pathname.startsWith('/api/')) {
      return Response.json(
        { error: 'Authentication is required' },
        { status: 401 },
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    loginUrl.searchParams.set(
      'next',
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
    );
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
