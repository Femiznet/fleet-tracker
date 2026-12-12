import { getCloudflareContext } from '@opennextjs/cloudflare';
import { isIP } from 'node:net';

function ipv4ToNumber(address: string) {
  const parts = address.split('.').map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return null;
  }

  return parts.reduce((value, part) => value * 256 + part, 0);
}

function isInIpv4Range(address: string, network: string, prefix: number) {
  const addressNumber = ipv4ToNumber(address);
  const networkNumber = ipv4ToNumber(network);
  if (addressNumber === null || networkNumber === null) return false;

  const shift = 32 - prefix;
  return (
    Math.floor(addressNumber / 2 ** shift) ===
    Math.floor(networkNumber / 2 ** shift)
  );
}

function ipv6ToBigInt(address: string) {
  let normalized = address.toLowerCase();
  const embeddedIpv4 = normalized.match(/(?:^|:)(\d+\.\d+\.\d+\.\d+)$/);
  if (embeddedIpv4) {
    const ipv4 = ipv4ToNumber(embeddedIpv4[1]);
    if (ipv4 === null) return null;
    normalized = normalized.replace(
      embeddedIpv4[1],
      `${((ipv4 >>> 16) & 0xffff).toString(16)}:${(ipv4 & 0xffff).toString(16)}`,
    );
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (
    missing < 0 ||
    (halves.length === 1 && missing !== 0) ||
    [...left, ...right].some((part) => !/^[0-9a-f]{1,4}$/.test(part))
  ) {
    return null;
  }

  const groups = [
    ...left,
    ...Array.from({ length: missing }, () => '0'),
    ...right,
  ];
  return BigInt(`0x${groups.map((group) => group.padStart(4, '0')).join('')}`);
}

function isInIpv6Range(address: bigint, network: string, prefix: number) {
  const networkAddress = ipv6ToBigInt(network);
  if (networkAddress === null) return false;
  const shift = BigInt(128 - prefix);
  return address >> shift === networkAddress >> shift;
}

function isPublicIp(address: string) {
  const version = isIP(address);
  if (version === 4) {
    const blockedRanges: [string, number][] = [
      ['0.0.0.0', 8],
      ['10.0.0.0', 8],
      ['100.64.0.0', 10],
      ['127.0.0.0', 8],
      ['169.254.0.0', 16],
      ['172.16.0.0', 12],
      ['192.0.0.0', 24],
      ['192.0.2.0', 24],
      ['192.88.99.0', 24],
      ['192.168.0.0', 16],
      ['198.18.0.0', 15],
      ['198.51.100.0', 24],
      ['203.0.113.0', 24],
      ['224.0.0.0', 4],
      ['240.0.0.0', 4],
    ];
    return !blockedRanges.some(([network, prefix]) =>
      isInIpv4Range(address, network, prefix),
    );
  }

  if (version === 6) {
    const parsed = ipv6ToBigInt(address);
    if (parsed === null || !isInIpv6Range(parsed, '2000::', 3)) {
      return false;
    }

    const blockedRanges: [string, number][] = [
      ['2001::', 23],
      ['2001:db8::', 32],
      ['2002::', 16],
    ];
    return !blockedRanges.some(([network, prefix]) =>
      isInIpv6Range(parsed, network, prefix),
    );
  }

  return false;
}

function isCloudflareRuntime() {
  try {
    return Boolean(getCloudflareContext().env);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes(
        '`getCloudflareContext` has been called without having called `initOpenNextCloudflareForDev`',
      )
    ) {
      return false;
    }

    throw error;
  }
}

export async function validateAiEndpoint(endpointUrl: string) {
  let url: URL;
  try {
    url = new URL(endpointUrl);
  } catch {
    throw new Error('Enter a valid endpoint URL');
  }

  if (
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new Error('Endpoint must be a public HTTPS URL without credentials');
  }

  const hostname = url.hostname
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home.arpa') ||
    hostname.endsWith('.test') ||
    hostname.endsWith('.invalid') ||
    !hostname.includes('.')
  ) {
    throw new Error('Endpoint host must be publicly reachable');
  }

  // Cloudflare Workers enforce resolved public egress through Wrangler config.
  if (isIP(hostname)) {
    if (!isPublicIp(hostname)) {
      throw new Error('Endpoint host must be publicly reachable');
    }
  } else if (!isCloudflareRuntime()) {
    try {
      const { lookup } = await import('node:dns/promises');
      const addresses = await lookup(hostname, { all: true, verbatim: true });
      if (
        addresses.length === 0 ||
        addresses.some(({ address }) => !isPublicIp(address))
      ) {
        throw new Error('Endpoint host must be publicly reachable');
      }
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'Endpoint host must be publicly reachable'
      ) {
        throw error;
      }

      throw new Error('Endpoint host could not be verified as public');
    }
  }

  return url;
}
