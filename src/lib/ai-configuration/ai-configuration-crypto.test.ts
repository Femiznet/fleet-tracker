import assert from 'node:assert/strict';
import test from 'node:test';
import { decryptAiApiKey, encryptAiApiKey } from './ai-configuration-crypto';

test('encrypts API keys and decrypts them only with the configured secret', () => {
  const originalSecret = process.env.AI_CONFIG_ENCRYPTION_KEY;
  process.env.AI_CONFIG_ENCRYPTION_KEY =
    'test-only-ai-configuration-encryption-secret';

  try {
    const encrypted = encryptAiApiKey('provider-secret-1234');
    assert.notEqual(encrypted, 'provider-secret-1234');
    assert.equal(decryptAiApiKey(encrypted), 'provider-secret-1234');

    process.env.AI_CONFIG_ENCRYPTION_KEY =
      'different-test-encryption-secret-value';
    assert.throws(() => decryptAiApiKey(encrypted));
  } finally {
    if (originalSecret === undefined) {
      delete process.env.AI_CONFIG_ENCRYPTION_KEY;
    } else {
      process.env.AI_CONFIG_ENCRYPTION_KEY = originalSecret;
    }
  }
});
