import type { LookupAddress } from 'node:dns';
import type { AgentOptions } from 'node:https';

type Lookup = NonNullable<AgentOptions['lookup']>;

export function createPinnedLookup(
  expectedHostname: string,
  addresses: readonly LookupAddress[],
): Lookup {
  if (addresses.length === 0) {
    throw new Error('Endpoint host could not be verified as public');
  }
  const expectedHost = expectedHostname.replace(/\.$/, '').toLowerCase();

  return (hostname, options, callback) => {
    if (hostname.replace(/\.$/, '').toLowerCase() !== expectedHost) {
      callback(
        Object.assign(new Error('Endpoint hostname changed'), {
          code: 'ENOTFOUND',
        }),
        '',
        0,
      );
      return;
    }

    if (options.all) {
      callback(null, [...addresses]);
      return;
    }

    const [address] = addresses;
    callback(null, address.address, address.family);
  };
}
