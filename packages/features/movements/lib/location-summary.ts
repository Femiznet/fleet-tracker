import { and, asc, count, eq, sql, type SQL } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  geofenceZones,
  skids,
  truckCurrentLocations,
  trucks,
} from '@fleet/database/schema';

type GeofenceType = (typeof geofenceZones.$inferSelect)['type'];
export type MovementLocationCategory = 'plant' | 'customer' | 'outside_plant';
export type MovementLocationCategoryFilter = 'all' | MovementLocationCategory;
export type MovementLocationAssetFilter = 'all' | 'truck' | 'skid';

type LocationCount = {
  currentLoc: string;
  count: number;
};

type GeofenceLocation = {
  geofenceName: string | null;
  type: GeofenceType;
};

type SearchLocationRow = {
  id: string;
  assetNumber: string;
  currentLoc: string;
  geofenceName: string | null;
  geofenceType: GeofenceType | null;
  locationSource?: 'gps' | 'manual' | null;
  locationUpdatedAt?: Date | null;
};

const truckEffectiveLocation = sql<string>`
  COALESCE(${truckCurrentLocations.effectiveLocation}, ${trucks.currentLoc})
`;

export type MovementLocationFilters = {
  searchTerm: string;
  assetType: MovementLocationAssetFilter;
  category: MovementLocationCategoryFilter;
  locationName: string;
};

export type MovementLocationOption = {
  name: string;
  category: MovementLocationCategory;
};

export type MovementLocationSummary = {
  category: MovementLocationCategory;
  truckCount: number;
  skidCount: number;
};

export type MovementLocationSearchResult = {
  id: string;
  assetType: 'truck' | 'skid';
  assetNumber: string;
  category: MovementLocationCategory;
  locationName: string;
  locationSource: 'gps' | 'manual' | null;
  locationUpdatedAt: Date | null;
};

export type MovementLocationDashboard = {
  summary: MovementLocationSummary[];
  locations: MovementLocationOption[];
  results: MovementLocationSearchResult[];
  truncated: boolean;
};

export type MovementLocationResultsPage = {
  results: MovementLocationSearchResult[];
  total: number;
  page: number;
  pageCount: number;
};

const locationCategories: MovementLocationCategory[] = [
  'plant',
  'customer',
  'outside_plant',
];
const MAX_SEARCH_RESULTS_PER_TYPE = 100;

function normalizeLocation(location: string) {
  return location.trim().toLocaleUpperCase();
}

function getCategory(type: GeofenceType | null): MovementLocationCategory {
  if (type === 'plant') return 'plant';
  if (type === 'customer') return 'customer';
  return 'outside_plant';
}

function createGeofenceIndex(geofences: readonly GeofenceLocation[]) {
  const geofencesByLocation = new Map<string, GeofenceLocation>();

  for (const geofence of geofences) {
    if (!geofence.geofenceName?.trim()) continue;

    const key = normalizeLocation(geofence.geofenceName);
    const existing = geofencesByLocation.get(key);
    if (existing && existing.type !== geofence.type) {
      throw new Error(
        `Location "${geofence.geofenceName}" is classified as multiple geofence types`,
      );
    }

    if (!existing) geofencesByLocation.set(key, geofence);
  }

  return geofencesByLocation;
}

export function resolveMovementLocation(
  currentLoc: string,
  geofences: readonly GeofenceLocation[],
) {
  const normalized = normalizeLocation(currentLoc);
  const geofence = normalized
    ? createGeofenceIndex(geofences).get(normalized)
    : undefined;

  return {
    category: getCategory(geofence?.type ?? null),
    locationName:
      !normalized || normalized === 'PENDING'
        ? 'Location unavailable'
        : (geofence?.geofenceName?.trim() ?? currentLoc.trim()),
  };
}

export function summarizeMovementLocations(
  truckLocations: readonly LocationCount[],
  skidLocations: readonly LocationCount[],
  geofences: readonly GeofenceLocation[],
): MovementLocationSummary[] {
  const geofencesByLocation = createGeofenceIndex(geofences);
  const summary = new Map<MovementLocationCategory, MovementLocationSummary>(
    locationCategories.map((category) => [
      category,
      { category, truckCount: 0, skidCount: 0 },
    ]),
  );

  for (const { currentLoc, count: assetCount } of truckLocations) {
    const geofence = geofencesByLocation.get(normalizeLocation(currentLoc));
    summary.get(getCategory(geofence?.type ?? null))!.truckCount += assetCount;
  }

  for (const { currentLoc, count: assetCount } of skidLocations) {
    const geofence = geofencesByLocation.get(normalizeLocation(currentLoc));
    summary.get(getCategory(geofence?.type ?? null))!.skidCount += assetCount;
  }

  return locationCategories.map((category) => summary.get(category)!);
}

export function buildMovementLocationOptions(
  truckLocations: readonly LocationCount[],
  skidLocations: readonly LocationCount[],
  geofences: readonly GeofenceLocation[],
): MovementLocationOption[] {
  const geofencesByLocation = createGeofenceIndex(geofences);
  const locations = new Map<string, MovementLocationOption>();

  for (const [key, geofence] of geofencesByLocation) {
    locations.set(key, {
      name: geofence.geofenceName!.trim(),
      category: getCategory(geofence.type),
    });
  }

  for (const { currentLoc } of [...truckLocations, ...skidLocations]) {
    const normalized = normalizeLocation(currentLoc);
    if (!normalized || normalized === 'PENDING') continue;

    const geofence = geofencesByLocation.get(normalized);
    locations.set(normalized, {
      name: geofence?.geofenceName?.trim() ?? currentLoc.trim(),
      category: getCategory(geofence?.type ?? null),
    });
  }

  return [...locations.values()].sort((first, second) =>
    first.name.localeCompare(second.name),
  );
}

function createAssetConditions(
  filters: MovementLocationFilters,
  assetType: 'truck' | 'skid',
  assetNumber: typeof trucks.truckNum | typeof skids.skidNum,
  currentLoc: SQL | typeof trucks.currentLoc | typeof skids.currentLoc,
) {
  const conditions = [sql`TRUE`];
  const searchTerm = filters.searchTerm.trim();
  const locationName = filters.locationName.trim();

  if (filters.assetType !== 'all' && filters.assetType !== assetType) {
    conditions.push(sql`FALSE`);
  }

  if (filters.category === 'plant') {
    conditions.push(sql`${geofenceZones.type} = 'plant'`);
  } else if (filters.category === 'customer') {
    conditions.push(sql`${geofenceZones.type} = 'customer'`);
  } else if (filters.category === 'outside_plant') {
    conditions.push(
      sql`(${geofenceZones.type} IS NULL OR ${geofenceZones.type} NOT IN ('plant', 'customer'))`,
    );
  }

  if (locationName) {
    conditions.push(
      sql`(
        position(lower(${locationName}) in lower(${currentLoc})) > 0 OR
        position(lower(${locationName}) in lower(${geofenceZones.geofenceName})) > 0
      )`,
    );
  }

  if (searchTerm) {
    conditions.push(
      sql`(
        position(lower(${searchTerm}) in lower(${assetNumber})) > 0 OR
        position(lower(${searchTerm}) in lower(${currentLoc})) > 0 OR
        position(lower(${searchTerm}) in lower(${geofenceZones.geofenceName})) > 0
      )`,
    );
  }

  return conditions;
}

function mapSearchResult(
  row: SearchLocationRow,
  assetType: MovementLocationSearchResult['assetType'],
): MovementLocationSearchResult {
  const normalized = normalizeLocation(row.currentLoc);
  return {
    id: row.id,
    assetType,
    assetNumber: row.assetNumber,
    category: getCategory(row.geofenceType),
    locationName:
      !normalized || normalized === 'PENDING'
        ? 'Location unavailable'
        : (row.geofenceName?.trim() ?? row.currentLoc.trim()),
    locationSource: row.locationSource ?? null,
    locationUpdatedAt: row.locationUpdatedAt ?? null,
  };
}

export async function getMovementLocationDashboard(
  filters: MovementLocationFilters,
): Promise<MovementLocationDashboard> {
  const [truckLocations, skidLocations, geofences, truckMatches, skidMatches] =
    await Promise.all([
      db
        .select({ currentLoc: truckEffectiveLocation, count: count() })
        .from(trucks)
        .leftJoin(
          truckCurrentLocations,
          eq(truckCurrentLocations.truckId, trucks.id),
        )
        .groupBy(truckEffectiveLocation),
      db
        .select({ currentLoc: skids.currentLoc, count: count() })
        .from(skids)
        .groupBy(skids.currentLoc),
      db
        .select({
          geofenceName: geofenceZones.geofenceName,
          type: geofenceZones.type,
        })
        .from(geofenceZones)
        .orderBy(asc(geofenceZones.geofenceName)),
      db
        .select({
          id: trucks.id,
          assetNumber: trucks.truckNum,
          currentLoc: truckEffectiveLocation,
          geofenceName: geofenceZones.geofenceName,
          geofenceType: geofenceZones.type,
          locationSource: sql<'gps' | 'manual'>`
            COALESCE(
              ${truckCurrentLocations.effectiveSource},
              ${trucks.currentLocSource}
            )
          `,
          locationUpdatedAt: sql<Date | null>`
            COALESCE(
              ${truckCurrentLocations.effectiveAt},
              ${trucks.locationUpdatedAt}
            )
          `,
        })
        .from(trucks)
        .leftJoin(
          truckCurrentLocations,
          eq(truckCurrentLocations.truckId, trucks.id),
        )
        .leftJoin(
          geofenceZones,
          sql`UPPER(TRIM(${truckEffectiveLocation})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
        )
        .where(
          and(
            ...createAssetConditions(
              filters,
              'truck',
              trucks.truckNum,
              truckEffectiveLocation,
            ),
          ),
        )
        .orderBy(asc(trucks.truckNum))
        .limit(MAX_SEARCH_RESULTS_PER_TYPE + 1),
      db
        .select({
          id: skids.id,
          assetNumber: skids.skidNum,
          currentLoc: skids.currentLoc,
          geofenceName: geofenceZones.geofenceName,
          geofenceType: geofenceZones.type,
        })
        .from(skids)
        .leftJoin(
          geofenceZones,
          sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
        )
        .where(
          and(
            ...createAssetConditions(
              filters,
              'skid',
              skids.skidNum,
              skids.currentLoc,
            ),
          ),
        )
        .orderBy(asc(skids.skidNum))
        .limit(MAX_SEARCH_RESULTS_PER_TYPE + 1),
    ]);

  const summary = summarizeMovementLocations(
    truckLocations,
    skidLocations,
    geofences,
  );
  const locations = buildMovementLocationOptions(
    truckLocations,
    skidLocations,
    geofences,
  );
  const truncated =
    truckMatches.length > MAX_SEARCH_RESULTS_PER_TYPE ||
    skidMatches.length > MAX_SEARCH_RESULTS_PER_TYPE;
  const results = [
    ...truckMatches
      .slice(0, MAX_SEARCH_RESULTS_PER_TYPE)
      .map((row) => mapSearchResult(row, 'truck')),
    ...skidMatches
      .slice(0, MAX_SEARCH_RESULTS_PER_TYPE)
      .map((row) => mapSearchResult(row, 'skid')),
  ].sort(
    (first, second) =>
      first.assetType.localeCompare(second.assetType) ||
      first.assetNumber.localeCompare(second.assetNumber),
  );

  return { summary, locations, results, truncated };
}

export async function getMovementLocationSummary(): Promise<
  Pick<MovementLocationDashboard, 'summary' | 'locations'>
> {
  const [truckLocations, skidLocations, geofences] = await Promise.all([
    db
      .select({ currentLoc: truckEffectiveLocation, count: count() })
      .from(trucks)
      .leftJoin(
        truckCurrentLocations,
        eq(truckCurrentLocations.truckId, trucks.id),
      )
      .groupBy(truckEffectiveLocation),
    db
      .select({ currentLoc: skids.currentLoc, count: count() })
      .from(skids)
      .groupBy(skids.currentLoc),
    db
      .select({
        geofenceName: geofenceZones.geofenceName,
        type: geofenceZones.type,
      })
      .from(geofenceZones)
      .orderBy(asc(geofenceZones.geofenceName)),
  ]);
  return {
    summary: summarizeMovementLocations(
      truckLocations,
      skidLocations,
      geofences,
    ),
    locations: buildMovementLocationOptions(
      truckLocations,
      skidLocations,
      geofences,
    ),
  };
}

export async function getMovementLocationResults(
  filters: MovementLocationFilters,
  page: number,
  pageSize: number,
): Promise<MovementLocationResultsPage> {
  const [skidTotals, truckTotals] = await Promise.all([
    db
      .select({ value: count() })
      .from(skids)
      .leftJoin(
        geofenceZones,
        sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .where(
        and(
          ...createAssetConditions(
            filters,
            'skid',
            skids.skidNum,
            skids.currentLoc,
          ),
        ),
      ),
    db
      .select({ value: count() })
      .from(trucks)
      .leftJoin(
        truckCurrentLocations,
        eq(truckCurrentLocations.truckId, trucks.id),
      )
      .leftJoin(
        geofenceZones,
        sql`UPPER(TRIM(${truckEffectiveLocation})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .where(
        and(
          ...createAssetConditions(
            filters,
            'truck',
            trucks.truckNum,
            truckEffectiveLocation,
          ),
        ),
      ),
  ]);
  const skidCount = Number(skidTotals[0]?.value ?? 0);
  const truckCount = Number(truckTotals[0]?.value ?? 0);
  const total = skidCount + truckCount;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * pageSize;
  const skidOffset = Math.min(offset, skidCount);
  const skidLimit = Math.min(pageSize, Math.max(0, skidCount - skidOffset));
  const truckOffset = Math.max(0, offset - skidCount);
  const truckLimit = Math.max(
    0,
    Math.min(pageSize - skidLimit, truckCount - truckOffset),
  );

  const [skidRows, truckRows] = await Promise.all([
    skidLimit > 0
      ? db
          .select({
            id: skids.id,
            assetNumber: skids.skidNum,
            currentLoc: skids.currentLoc,
            geofenceName: geofenceZones.geofenceName,
            geofenceType: geofenceZones.type,
          })
          .from(skids)
          .leftJoin(
            geofenceZones,
            sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
          )
          .where(
            and(
              ...createAssetConditions(
                filters,
                'skid',
                skids.skidNum,
                skids.currentLoc,
              ),
            ),
          )
          .orderBy(asc(skids.skidNum))
          .limit(skidLimit)
          .offset(skidOffset)
      : Promise.resolve([]),
    truckLimit > 0
      ? db
          .select({
            id: trucks.id,
            assetNumber: trucks.truckNum,
            currentLoc: truckEffectiveLocation,
            geofenceName: geofenceZones.geofenceName,
            geofenceType: geofenceZones.type,
            locationSource: sql<'gps' | 'manual'>`
              COALESCE(
                ${truckCurrentLocations.effectiveSource},
                ${trucks.currentLocSource}
              )
            `,
            locationUpdatedAt: sql<Date | null>`
              COALESCE(
                ${truckCurrentLocations.effectiveAt},
                ${trucks.locationUpdatedAt}
              )
            `,
          })
          .from(trucks)
          .leftJoin(
            truckCurrentLocations,
            eq(truckCurrentLocations.truckId, trucks.id),
          )
          .leftJoin(
            geofenceZones,
            sql`UPPER(TRIM(${truckEffectiveLocation})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
          )
          .where(
            and(
              ...createAssetConditions(
                filters,
                'truck',
                trucks.truckNum,
                truckEffectiveLocation,
              ),
            ),
          )
          .orderBy(asc(trucks.truckNum))
          .limit(truckLimit)
          .offset(truckOffset)
      : Promise.resolve([]),
  ]);
  const results = [
    ...skidRows.map((row) => mapSearchResult(row, 'skid')),
    ...truckRows.map((row) => mapSearchResult(row, 'truck')),
  ];

  return {
    results,
    total,
    page: currentPage,
    pageCount,
  };
}
