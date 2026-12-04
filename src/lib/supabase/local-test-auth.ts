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
  allowedHosts: string[];
  environment: 'development' | 'preview' | 'cloudflare';
};

export function isCloudflareTestAuthEnabled(): boolean {
  return (
    process.env.LOCAL_TEST_AUTH_ENABLED === 'true' &&
    process.env.LOCAL_TEST_AUTH_ENVIRONMENT === 'cloudflare'
  );
}

function getLocalTestAuthConfig(): LocalTestAuthConfig | null {
  if (process.env.LOCAL_TEST_AUTH_ENABLED !== 'true') return null;
  const environment =
    process.env.NODE_ENV === 'development' && process.env.VERCEL !== '1'
      ? 'development'
      : process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'preview'
        ? 'preview'
        : process.env.LOCAL_TEST_AUTH_ENVIRONMENT === 'cloudflare'
          ? 'cloudflare'
          : null;
  if (!environment) {
    throw new Error(
      'Test authentication is only available locally, in a Vercel Preview deployment, or with explicit Cloudflare configuration',
    );
  }

  const email = process.env.LOCAL_TEST_AUTH_EMAIL?.trim().toLowerCase();
  const password = process.env.LOCAL_TEST_AUTH_PASSWORD;
  const secret = process.env.LOCAL_TEST_AUTH_SECRET;
  const configuredAllowedHost =
    process.env.LOCAL_TEST_AUTH_ALLOWED_HOST?.trim().toLowerCase() || null;
  const vercelDeploymentHost =
    environment === 'preview'
      ? process.env.VERCEL_URL?.trim().toLowerCase() || null
      : null;
  const allowedHosts = [configuredAllowedHost, vercelDeploymentHost].filter(
    (value): value is string => value !== null,
  );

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
  for (const allowedHost of allowedHosts) {
    if (
      normalizeHost(allowedHost) !== allowedHost ||
      isLoopbackHostname(allowedHost)
    ) {
      throw new Error(
        'Test auth allowed hosts must be hostnames without a scheme or port',
      );
    }
  }
  if (environment === 'preview' && allowedHosts.length === 0) {
    throw new Error(
      'Vercel Preview test authentication requires VERCEL_URL or LOCAL_TEST_AUTH_ALLOWED_HOST',
    );
  }
  if (environment === 'cloudflare' && !configuredAllowedHost) {
    throw new Error(
      'Cloudflare test authentication requires LOCAL_TEST_AUTH_ALLOWED_HOST',
    );
  }

  return { email, password, secret, allowedHosts, environment };
}

function normalizeHost(host: string | null): string | null {
  const value = host?.trim().toLowerCase();
  if (!value) return null;

  try {
    const url = new URL(`http://${value}`);
    if (
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
}

function isLoopbackHostname(host: string | null): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export function isLocalTestAuthRequest(
  host: string | null,
  forwardedHost: string | null,
): boolean {
  const config = getLocalTestAuthConfig();
  if (!config) return false;

  const suppliedHosts = [
    host,
    ...(forwardedHost
      ?.split(',')
      .map((value) => value.trim())
      .filter(Boolean) ?? []),
  ];
  const validHostnames = suppliedHosts
    .map(normalizeHost)
    .filter((value): value is string => value !== null);
  if (
    !validHostnames.length ||
    validHostnames.length !== suppliedHosts.length
  ) {
    return false;
  }
  if (validHostnames.every(isLoopbackHostname)) {
    return config.environment === 'development';
  }

  return Boolean(
    config.allowedHosts.length > 0 &&
    validHostnames.some((value) => config.allowedHosts.includes(value)) &&
    validHostnames.every(
      (value) =>
        config.allowedHosts.includes(value) || isLoopbackHostname(value),
    ),
  );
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
  host: string | null,
  forwardedHost: string | null,
): Promise<LocalTestUser | null> {
  await connection();
  if (!isLocalTestAuthRequest(host, forwardedHost) || !token) return null;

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
  const requestHeaders = await headers();
  const cookieStore = await cookies();
  return await verifyLocalTestSession(
    cookieStore.get(COOKIE_NAME)?.value,
    requestHeaders.get('host'),
    requestHeaders.get('x-forwarded-host'),
  );
}

export async function signInWithLocalTestAccount(
  email: string,
  password: string,
): Promise<'disabled' | 'invalid' | 'signed-in'> {
  const requestHeaders = await headers();
  if (
    !isLocalTestAuthRequest(
      requestHeaders.get('host'),
      requestHeaders.get('x-forwarded-host'),
    )
  ) {
    return 'disabled';
  }

  const config = getLocalTestAuthConfig();
  if (!config) return 'disabled';

  if (
    !safeEqual(email.trim().toLowerCase(), config.email) ||
    !safeEqual(password, config.password)
  ) {
    return 'invalid';
  }

  const payload = Buffer.from(
    JSON.stringify({
      email: config.email,
      expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
    }),
  ).toString('base64url');
  const token = `${payload}.${signPayload(payload, config.secret)}`;
  const cookieStore = await cookies();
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
    secure: config.environment !== 'development' || forwardedProto === 'https',
  });

  return 'signed-in';
}

export async function signOutLocalTestAccount(): Promise<boolean> {
  const requestHeaders = await headers();
  if (
    !isLocalTestAuthRequest(
      requestHeaders.get('host'),
      requestHeaders.get('x-forwarded-host'),
    )
  ) {
    return false;
  }

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return true;
}
