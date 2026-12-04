import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isCloudflareTestAuthEnabled,
  isLocalTestAuthRequest,
} from './local-test-auth';

const authEnvironmentKeys = [
  'LOCAL_TEST_AUTH_ENABLED',
  'LOCAL_TEST_AUTH_ENVIRONMENT',
  'LOCAL_TEST_AUTH_ALLOWED_HOST',
  'LOCAL_TEST_AUTH_EMAIL',
  'LOCAL_TEST_AUTH_PASSWORD',
  'LOCAL_TEST_AUTH_SECRET',
  'VERCEL',
  'VERCEL_ENV',
] as const;

function withCloudflareTestAuth(
  allowedHost: string | undefined,
  run: () => void,
): void {
  const previousValues = new Map(
    authEnvironmentKeys.map((key) => [key, process.env[key]]),
  );

  process.env.LOCAL_TEST_AUTH_ENABLED = 'true';
  process.env.LOCAL_TEST_AUTH_ENVIRONMENT = 'cloudflare';
  process.env.LOCAL_TEST_AUTH_EMAIL = 'tester@example.com';
  process.env.LOCAL_TEST_AUTH_PASSWORD = 'a-long-test-password';
  process.env.LOCAL_TEST_AUTH_SECRET =
    'a-secret-with-at-least-thirty-two-bytes';
  if (allowedHost === undefined) {
    delete process.env.LOCAL_TEST_AUTH_ALLOWED_HOST;
  } else {
    process.env.LOCAL_TEST_AUTH_ALLOWED_HOST = allowedHost;
  }
  process.env.VERCEL = '1';
  process.env.VERCEL_ENV = 'production';

  try {
    run();
  } finally {
    for (const [key, value] of previousValues) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

test('allows Cloudflare test auth only on its configured host', () => {
  withCloudflareTestAuth('fleet-tracker.example.workers.dev', () => {
    assert.equal(isCloudflareTestAuthEnabled(), true);
    assert.equal(
      isLocalTestAuthRequest('fleet-tracker.example.workers.dev', null),
      true,
    );
    assert.equal(
      isLocalTestAuthRequest(
        'fleet-tracker.example.workers.dev',
        'other.example.com',
      ),
      false,
    );
    assert.equal(isLocalTestAuthRequest('other.example.com', null), false);
  });
});

test('requires an allowlisted host for Cloudflare test auth', () => {
  withCloudflareTestAuth(undefined, () => {
    assert.throws(
      () => isLocalTestAuthRequest('fleet.example.com', null),
      /Cloudflare test authentication requires LOCAL_TEST_AUTH_ALLOWED_HOST/,
    );
  });
});
