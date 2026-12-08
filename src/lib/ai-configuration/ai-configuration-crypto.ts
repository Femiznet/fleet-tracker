import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

const DEVELOPMENT_SECRET = 'fleet-tracker-ai-config-development-only-secret';

function getEncryptionKey() {
  const secret = process.env.AI_CONFIG_ENCRYPTION_KEY;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('AI_CONFIG_ENCRYPTION_KEY must be configured');
    }

    return createHash('sha256').update(DEVELOPMENT_SECRET).digest();
  }

  if (Buffer.byteLength(secret) < 32) {
    throw new Error('AI_CONFIG_ENCRYPTION_KEY must be at least 32 bytes');
  }

  return createHash('sha256').update(secret).digest();
}

export function encryptAiApiKey(apiKey: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(apiKey, 'utf8'),
    cipher.final(),
  ]);

  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

export function decryptAiApiKey(encryptedApiKey: string) {
  const [version, encodedIv, encodedTag, encodedCiphertext, extra] =
    encryptedApiKey.split('.');
  if (
    version !== 'v1' ||
    !encodedIv ||
    !encodedTag ||
    !encodedCiphertext ||
    extra !== undefined
  ) {
    throw new Error('Stored AI API key has an unsupported format');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(encodedIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
