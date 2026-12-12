import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAiEndpoint } from '../lib/endpoints';
import { createPinnedLookup } from '../lib/pinned-https';

test('rejects non-HTTPS and private endpoint addresses', async () => {
  const options = { manageRuntime: false };
  await assert.rejects(
    validateAiEndpoint('not a URL', options),
    /valid endpoint URL/,
  );
  await assert.rejects(
    validateAiEndpoint('http://api.example.com/v1/chat/completions', options),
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
    await assert.rejects(
      validateAiEndpoint(address, options),
      /publicly reachable/,
    );
  }
  await assert.rejects(
    validateAiEndpoint('https://localhost/v1/chat/completions', options),
    /publicly reachable/,
  );
  await assert.rejects(
    validateAiEndpoint('https://localhost./v1/chat/completions', options),
    /publicly reachable/,
  );
  await assert.rejects(
    validateAiEndpoint(
      'https://user:password@api.example.com/v1/chat/completions',
      options,
    ),
    /without credentials/,
  );
});

test('accepts a public HTTPS IP endpoint', async () => {
  const endpoint = await validateAiEndpoint(
    'https://8.8.8.8/v1/chat/completions',
    { manageRuntime: false },
  );
  assert.equal(endpoint.protocol, 'https:');
  assert.equal(endpoint.hostname, '8.8.8.8');
});

test('pinned lookup returns only the addresses already validated', async () => {
  const addresses = [{ address: '93.184.216.34', family: 4 }];
  const lookup = createPinnedLookup('api.example.com', addresses);

  const resolved = await new Promise<string>((resolve, reject) => {
    lookup('api.example.com', { all: false }, (error, address) => {
      if (error) {
        reject(error);
      } else if (typeof address === 'string') {
        resolve(address);
      } else {
        reject(new Error('Expected a single pinned address'));
      }
    });
  });

  assert.equal(resolved, addresses[0].address);
});
