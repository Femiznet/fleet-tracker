import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAiEndpoint } from './ai-configuration-endpoint';

test('rejects non-HTTPS and private endpoint addresses', async () => {
  await assert.rejects(validateAiEndpoint('not a URL'), /valid endpoint URL/);
  await assert.rejects(
    validateAiEndpoint('http://api.example.com/v1/chat/completions'),
    /HTTPS/,
  );
  for (const address of [
    'https://127.0.0.1/v1/chat/completions',
    'https://10.1.2.3/v1/chat/completions',
    'https://172.16.0.1/v1/chat/completions',
    'https://192.168.1.1/v1/chat/completions',
    'https://169.254.169.254/v1/chat/completions',
    'https://[::1]/v1/chat/completions',
    'https://[fc00::1]/v1/chat/completions',
    'https://[fe80::1]/v1/chat/completions',
  ]) {
    await assert.rejects(validateAiEndpoint(address), /publicly reachable/);
  }
  await assert.rejects(
    validateAiEndpoint('https://localhost/v1/chat/completions'),
    /publicly reachable/,
  );
  await assert.rejects(
    validateAiEndpoint('https://localhost./v1/chat/completions'),
    /publicly reachable/,
  );
  await assert.rejects(
    validateAiEndpoint(
      'https://user:password@api.example.com/v1/chat/completions',
    ),
    /without credentials/,
  );
});

test('accepts a public HTTPS IP endpoint', async () => {
  const endpoint = await validateAiEndpoint(
    'https://8.8.8.8/v1/chat/completions',
  );
  assert.equal(endpoint.protocol, 'https:');
  assert.equal(endpoint.hostname, '8.8.8.8');
});
