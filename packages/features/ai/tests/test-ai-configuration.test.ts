import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from '@fleet/database';
import { testAiConfiguration } from '../services';

test('connection tests return a structured validation failure for HTTP endpoints', async () => {
  const result = await testAiConfiguration({
    db,
    manageRuntime: false,
    endpointUrl: 'http://example.com/v1/chat/completions',
    model: 'test-model',
    apiKey: 'test-only',
  });

  if (result.success) {
    throw new Error('Expected the endpoint to be rejected');
  }

  assert.equal(result.error.stage, 'validation');
  assert.equal(result.error.code, 'AI_TEST_CONFIGURATION_INVALID');
  assert.match(result.error.message, /HTTPS/);
});
