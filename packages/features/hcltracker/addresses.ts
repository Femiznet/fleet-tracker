// lib/hcltracker/address.ts
import { HCL_BASE_URL } from './config';
import { queryHclTracker } from './utils';
import { z } from 'zod';
import { addressCoordinatesSchema } from './validator';



async function fetchHclAddress({
  lat,
  lon,
  cookies,
}: {
  lat: string;
  lon: string;
  cookies: string;
}) {
  return fetch(
    `${HCL_BASE_URL}/ui/address?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Cookie: cookies,
        'X-Requested-With': 'XMLHttpRequest',
      },
      redirect: 'manual',
      cache: 'no-store',
    },
  );
}


export async function getCleanAddress(
  lat: number,
  lon: number,
): Promise<string | null> {
  const coordinates = addressCoordinatesSchema.parse({
    lat: String(lat),
    lon: String(lon),
  });
  const latStr = String(coordinates.lat);
  const lonStr = String(coordinates.lon);

  const result = await queryHclTracker({
    fetchApiWithCookies: (cookies: string) =>
      fetchHclAddress({ lat: latStr, lon: lonStr, cookies }),
    parseResponse: async (res) => ({
      lat: latStr,
      lon: lonStr,
      address: (await res.text()).trim(),
    }),
  });

  if (!result.success) {
    throw new Error(`${result.message}`);
  }

  const parsed = z
    .object({ data: z.object({ address: z.string() }) })
    .safeParse(result.data);
  if (!parsed.success) {
    throw new Error('HCL tracker returned an invalid address response');
  }

  return parsed.data.data.address.trim() || null;
}