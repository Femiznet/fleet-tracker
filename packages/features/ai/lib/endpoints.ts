import type { LookupAddress } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { createPinnedLookup } from './pinned-https';

export type AiEndpointRuntimeOptions = {
  manageRuntime: boolean;
};

type ResolvedAiEndpoint = {
  url: URL;
  hostname: string;
  addresses: LookupAddress[];
};

export class AiEndpointValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiEndpointValidationError';
  }
}

function createWebResponseBody(
  incoming: IncomingMessage,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let chunk: Buffer | null = incoming.read();
      if (chunk === null && !incoming.readableEnded) {
        await new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            incoming.off('readable', onReadable);
            incoming.off('end', onEnd);
            incoming.off('error', onError);
          };
          const onReadable = () => {
            cleanup();
            resolve();
          };
          const onEnd = () => {
            cleanup();
            resolve();
          };
          const onError = (error: Error) => {
            cleanup();
            reject(error);
          };

          incoming.once('readable', onReadable);
          incoming.once('end', onEnd);
          incoming.once('error', onError);
          if (incoming.readableEnded) onEnd();
        });
        chunk = incoming.read();
      }

      if (chunk !== null) {
        controller.enqueue(new Uint8Array(chunk));
      } else if (incoming.readableEnded) {
        controller.close();
      }
    },
    cancel(reason) {
      if (reason instanceof Error) incoming.destroy(reason);
      else incoming.destroy();
    },
  });
}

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

async function resolveAiEndpoint(
  endpointUrl: string,
  options: AiEndpointRuntimeOptions,
): Promise<ResolvedAiEndpoint> {
  let url: URL;
  try {
    url = new URL(endpointUrl);
  } catch {
    throw new AiEndpointValidationError('Enter a valid endpoint URL');
  }

  if (
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new AiEndpointValidationError(
      'Endpoint must be a public HTTPS URL without credentials',
    );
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
    throw new AiEndpointValidationError(
      'Endpoint host must be publicly reachable',
    );
  }

  let addresses: LookupAddress[] = [];
  if (isIP(hostname)) {
    if (!isPublicIp(hostname)) {
      throw new AiEndpointValidationError(
        'Endpoint host must be publicly reachable',
      );
    }
    addresses = [{ address: hostname, family: isIP(hostname) }];
  } else if (!options.manageRuntime) {
    try {
      const { lookup } = await import('node:dns/promises');
      addresses = await lookup(hostname, { all: true, verbatim: true });
      if (
        addresses.length === 0 ||
        addresses.some(({ address }) => !isPublicIp(address))
      ) {
        throw new AiEndpointValidationError(
          'Endpoint host must be publicly reachable',
        );
      }
    } catch (error) {
      if (error instanceof AiEndpointValidationError) {
        throw error;
      }

      throw new AiEndpointValidationError(
        'Endpoint host could not be verified as public',
      );
    }
  }

  return { url, hostname, addresses };
}

export async function validateAiEndpoint(
  endpointUrl: string,
  options: AiEndpointRuntimeOptions,
) {
  const resolvedEndpoint = await resolveAiEndpoint(endpointUrl, options);
  return resolvedEndpoint.url;
}

export async function fetchAiEndpoint(
  endpointUrl: string,
  init: RequestInit,
  options: AiEndpointRuntimeOptions,
): Promise<Response> {
  const resolvedEndpoint = await resolveAiEndpoint(endpointUrl, options);
  if (options.manageRuntime) {
    return fetch(resolvedEndpoint.url, init);
  }

  const { Agent, request } = await import('node:https');
  const agent = new Agent({
    keepAlive: false,
    lookup: createPinnedLookup(
      resolvedEndpoint.hostname,
      resolvedEndpoint.addresses,
    ),
  });
  const requestHeaders: Record<string, string> = {};
  new Headers(init.headers).forEach((value, key) => {
    requestHeaders[key] = value;
  });

  let body: string | Uint8Array | undefined;
  if (typeof init.body === 'string') {
    body = init.body;
  } else if (init.body instanceof ArrayBuffer) {
    body = Buffer.from(init.body);
  } else if (ArrayBuffer.isView(init.body)) {
    body = Buffer.from(
      init.body.buffer,
      init.body.byteOffset,
      init.body.byteLength,
    );
  } else if (init.body !== null && init.body !== undefined) {
    agent.destroy();
    throw new TypeError('AI endpoint requests require a string or byte body');
  }

  return new Promise<Response>((resolve, reject) => {
    let outgoing: ReturnType<typeof request>;
    try {
      outgoing = request(resolvedEndpoint.url, {
        agent,
        headers: requestHeaders,
        method: init.method ?? 'GET',
        signal: init.signal ?? undefined,
      });
    } catch (error) {
      agent.destroy();
      reject(error);
      return;
    }

    outgoing.once('response', (incoming) => {
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (Array.isArray(value)) {
          for (const entry of value) responseHeaders.append(name, entry);
        } else if (value !== undefined) {
          responseHeaders.set(name, value);
        }
      }

      const status = incoming.statusCode ?? 502;
      const bodyNotAllowed = status === 204 || status === 205 || status === 304;
      const responseBody = bodyNotAllowed
        ? null
        : createWebResponseBody(incoming);
      if (bodyNotAllowed) incoming.resume();
      incoming.once('close', () => agent.destroy());
      resolve(
        new Response(responseBody, {
          headers: responseHeaders,
          status,
          statusText: incoming.statusMessage,
        }),
      );
    });
    outgoing.once('error', (error) => {
      agent.destroy();
      reject(error);
    });
    outgoing.end(body);
  });
}
