import assert from 'node:assert/strict';
import test from 'node:test';
import { logApplicationFailure } from './action-error-logging';

test('logs nested application failures while redacting sensitive values', () => {
  const logged: string[] = [];
  const originalError = console.error;
  console.error = (...args) => {
    logged.push(args.join(' '));
  };

  try {
    const cause = Object.assign(
      new Error(
        'Bearer access-token-value api_key=header-key-value {"password":"json-password"}',
      ),
      { code: 'EHOSTUNREACH' },
    );
    const error = Object.assign(
      new Error(
        'Connection failed for postgresql://db-user:db-password@db.example/app and https://api.example.test/v1?token=url-token',
      ),
      { code: 'ECONNREFUSED', cause },
    );

    logApplicationFailure('database connection', error);
  } finally {
    console.error = originalError;
  }

  const output = logged.join('\n');
  assert.match(output, /Application Failure/);
  assert.match(output, /database connection/);
  assert.match(output, /ECONNREFUSED/);
  assert.match(output, /EHOSTUNREACH/);
  assert.doesNotMatch(
    output,
    /db-password|url-token|access-token-value|header-key-value|json-password/,
  );
});
