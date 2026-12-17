import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { connection } from 'next/server';

const COOKIE_NAME = 'fleet_local_test_session';
const SESSION_TTL_SECONDS = 4 * 60 * 60;

const sessionPayloadSchema = z.object({
  email: z.string().email(),
  expiresAt: z.number().int().positive(),
});

export type LocalTestUser = {
  id: string;
  email: string;
};

type LocalTestAuthConfig = {
  email: string;
  password: string;
  secret: string;
  environment: 'dev' | 'preview';
};

export function isLocalTestAuthEnabled(): boolean {
  return process.env.LOCAL_TEST_AUTH_ENABLED === 'true';
}

export function isIndevelopmentOrPreviewEnvironment(): boolean {
  return (
    process.env.ENVIRONMENT === 'development' ||
    process.env.ENVIRONMENT === 'preview'
  );
}

function getLocalTestAuthConfig(): LocalTestAuthConfig | null {
  if (process.env.LOCAL_TEST_AUTH_ENABLED !== 'true') return null;

  const environment =
    process.env.ENVIRONMENT === 'development'
      ? 'dev'
      : process.env.ENVIRONMENT === 'preview'
        ? 'preview'
        : null;

  if (!environment) {
    throw new Error(
      'Test authentication is only available in development and preview environments',
    );
  }

  const email = process.env.LOCAL_TEST_AUTH_EMAIL?.trim().toLowerCase();
  const password = process.env.LOCAL_TEST_AUTH_PASSWORD;
  const secret = process.env.LOCAL_TEST_AUTH_SECRET;

  if (!email || !password || !secret) {
    throw new Error(
      'Set LOCAL_TEST_AUTH_EMAIL, LOCAL_TEST_AUTH_PASSWORD, and LOCAL_TEST_AUTH_SECRET to enable local test authentication',
    );
  }
  if (password.length < 12) {
    throw new Error('LOCAL_TEST_AUTH_PASSWORD must be at least 12 characters');
  }
  if (secret.length < 32) {
    throw new Error('LOCAL_TEST_AUTH_SECRET must be at least 32 characters');
  }

  return { email, password, secret, environment };
}

function signPayload(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export async function verifyLocalTestSession(
  token: string | undefined,
): Promise<LocalTestUser | null> {
  await connection();
  if (!token) return null;

  const config = getLocalTestAuthConfig();
  if (!config) return null;

  const [payload, signature, ...extra] = token.split('.');
  if (!payload || !signature || extra.length > 0) return null;
  if (!safeEqual(signPayload(payload, config.secret), signature)) return null;

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const parsed = sessionPayloadSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.email.toLowerCase() !== config.email ||
    parsed.data.expiresAt <= Date.now()
  ) {
    return null;
  }

  return {
    id: 'local-test-user',
    email: config.email,
  };
}

export async function getLocalTestUser(): Promise<LocalTestUser | null> {
  const cookieStore = await cookies();
  return await verifyLocalTestSession(cookieStore.get(COOKIE_NAME)?.value);
}

export async function signInWithLocalTestAccount(
  email: string,
  password: string,
): Promise<'disabled' | 'invalid' | 'signed-in'> {
  // ✅ Exit immediately if disabled—don't touch headers() or cookies()
  const config = getLocalTestAuthConfig();
  if (!config) return 'disabled';

  if (
    !safeEqual(email.trim().toLowerCase(), config.email) ||
    !safeEqual(password, config.password)
  ) {
    return 'invalid';
  }

  // ✅ Resolve both headers() and cookies() simultaneously with Promise.all
  // so the second call doesn't run after an await drops AsyncLocalStorage
  const [requestHeaders, cookieStore] = await Promise.all([
    headers(),
    cookies(),
  ]);

  const payload = Buffer.from(
    JSON.stringify({
      email: config.email,
      expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
    }),
  ).toString('base64url');
  const token = `${payload}.${signPayload(payload, config.secret)}`;

  const forwardedProto = requestHeaders
    .get('x-forwarded-proto')
    ?.split(',')[0]
    .trim()
    .toLowerCase();

  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
    secure: config.environment !== 'dev' || forwardedProto === 'https',
  });

  return 'signed-in';
}


export async function signOutLocalTestAccount(): Promise<boolean> {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return true;
}
