import { timingSafeEqual } from 'node:crypto';

function bearerMatches(header: string | null, secret: string): boolean {
  const expected = `Bearer ${secret}`;
  if (!header) return false;
  const headerBytes = Buffer.from(header);
  const expectedBytes = Buffer.from(expected);
  return (
    headerBytes.length === expectedBytes.length &&
    timingSafeEqual(headerBytes, expectedBytes)
  );
}

export function cronAuthorizationError(request: Request): Response | null {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return Response.json(
      { ok: false, error: 'CRON_SECRET is not set' },
      { status: 500 },
    );
  }

  if (!bearerMatches(request.headers.get('authorization'), secret)) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  return null;
}
