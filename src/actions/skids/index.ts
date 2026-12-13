'use server';

import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import {
  actionError,
  failedAction,
  invalidActionInput,
  type ActionResult,
} from '@/actions/action-result';
import { db } from '@fleet/database';
import {
  customers,
  geofenceZones,
  movements,
  skidStateEnum,
  skids,
  trips,
  type Skid,
} from '@fleet/database/schema';
import { alias } from 'drizzle-orm/pg-core';
import { revalidatePath } from 'next/cache';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import { z } from 'zod';

const activeSkidMovements = alias(movements, 'active_skid_movements');
const inboundTrips = alias(trips, 'returnable_skid_inbound_trips');
const plantSkidSearchSchema = z.string().trim().min(1).max(100);
const skidManagementSearchSchema = z
  .object({
    query: z.string().trim().min(1).max(100),
    page: z.number().int().min(1).default(1),
  })
  .strict();
const SKID_MANAGEMENT_PAGE_SIZE = 10;
const skidRegistrationSchema = z
  .object({
    skidNum: z.string().trim().min(1).max(100),
    slugNum: z
      .string()
      .trim()
      .max(4)
      .refine(
        (value) => value.length === 0 || /^[0-9]{4}$/.test(value),
        'Secondary / slug number must be exactly 4 digits.',
      )
      .nullable()
      .optional(),
    currentLoc: z.string().trim().min(1).max(255),
    state: z.enum(skidStateEnum.enumValues).default('empty'),
    isNew: z.boolean().default(false),
  })
  .strict();

export type PlantStatusSkidOption = {
  id: string;
  customerId: string | null;
  customerName: string | null;
  skidNum: string;
  status: Skid['status'];
  state: Skid['state'];
  isForWashing: boolean;
  isNew: boolean;
  maintenanceNote: string | null;
  plantStatusPriority: Skid['plantStatusPriority'];
};

export type SkidManagementItem = Pick<
  Skid,
  'id' | 'skidNum' | 'slugNum' | 'currentLoc' | 'isNew'
>;

const updateSkidManagementSchema = z
  .object({
    id: z.string().uuid(),
    skidNum: z.string().trim().min(1).max(100),
    slugNum: z
      .string()
      .trim()
      .max(4)
      .refine(
        (value) => value.length === 0 || /^[0-9]{4}$/.test(value),
        'Secondary / slug number must be exactly 4 digits.',
      )
      .nullable()
      .optional(),
    currentLoc: z.string().trim().min(1).max(255),
    isNew: z.boolean(),
  })
  .strict();

const yardAuditResetSchema = z
  .object({
    force: z.boolean().default(false),
  })
  .strict();
const yardAuditLocationSchema = z
  .object({
    id: z.string().uuid(),
    location: z.enum(['pending', 'in_plant']),
  })
  .strict();
const yardAuditListSchema = z
  .object({
    section: z.enum(['pending', 'confirmed', 'in_transit']),
    query: z.string().trim().max(100).default(''),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(20).default(5),
  })
  .strict();

export type YardAuditSkid = {
  id: string;
  skidNum: string;
  status: Skid['status'];
  currentLoc: string;
  locationVerificationStatus: Skid['locationVerificationStatus'];
  isInTransit: boolean;
};

export type YardAuditSkidPage = {
  skids: YardAuditSkid[];
  total: number;
  page: number;
  pageCount: number;
};

export type YardAuditSummary = {
  allNonTransit: number;
  confirmed: number;
  pending: number;
  inTransit: number;
};

function activeSkidTransitCondition() {
  return sql<boolean>`EXISTS (
    SELECT 1
    FROM ${trips}
    INNER JOIN ${movements} ON ${movements.id} = ${trips.movementId}
    WHERE ${trips.status} = 'in_transit'
      AND ${movements.status} = 'in_progress'
      AND (
        ${movements.skidIdOut} = ${skids.id}
        OR ${movements.skidIdIn} = ${skids.id}
      )
  )`;
}

function isSkidInTransitCondition() {
  return sql<boolean>`(
    ${skids.status} = 'in_transit'
    OR ${activeSkidTransitCondition()}
  )`;
}

function revalidateSkidViews() {
  revalidatePath('/register');
  revalidatePath('/tracking');
  revalidatePath('/plant-status');
  revalidatePath('/yard-audit');
  revalidatePath('/movements/new');
  revalidatePath('/messages');
}

function databaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}

export async function listSkidRegistrationLocationsAction(): Promise<
  ActionResult<string[]>
> {
  try {
    await requireAuthenticatedUser();
    const rows = await db
      .select({ geofenceName: geofenceZones.geofenceName })
      .from(geofenceZones)
      .orderBy(asc(geofenceZones.geofenceName));

    return {
      success: true,
      data: rows
        .map((row) => row.geofenceName?.trim() ?? '')
        .filter((name) => name.length > 0),
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load skid registration locations'),
    };
  }
}

export async function registerSkidAction(
  input: unknown,
): Promise<ActionResult<Skid>> {
  const parsed = skidRegistrationSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid skid registration data');
  }

  try {
    await requireAuthenticatedUser();
    const locationKey = parsed.data.currentLoc.trim().toLocaleUpperCase();
    const [location] = await db
      .select({
        geofenceName: geofenceZones.geofenceName,
        type: geofenceZones.type,
      })
      .from(geofenceZones)
      .where(sql`UPPER(TRIM(${geofenceZones.geofenceName})) = ${locationKey}`)
      .limit(1);

    if (!location?.geofenceName?.trim()) {
      return failedAction(
        'Choose a location from the available geofence zones.',
        400,
        { code: 'INVALID_LOCATION', field: 'currentLoc' },
      );
    }

    const [skid] = await db
      .insert(skids)
      .values({
        skidNum: parsed.data.skidNum,
        slugNum: parsed.data.slugNum?.trim() || null,
        customerId: null,
        currentLoc: location.geofenceName.trim(),
        locationVerificationStatus:
          location.type === 'plant' && locationKey === 'GASTECH PLANT'
            ? 'in_plant'
            : 'pending',
        status: 'available',
        state: parsed.data.state,
        isForWashing: false,
        maintenanceNote: null,
        plantStatusPriority: null,
        isNew: parsed.data.isNew,
      })
      .onConflictDoNothing()
      .returning();

    if (!skid) {
      return failedAction(
        'That skid number or secondary number is already registered.',
        409,
        { code: 'SKID_IDENTIFIER_CONFLICT' },
      );
    }

    revalidateSkidViews();
    return { success: true, data: skid };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to register skid'),
    };
  }
}

export async function listSkidsAction(): Promise<ActionResult<Skid[]>> {
  try {
    await requireAuthenticatedUser();
    const data = await db.select().from(skids).orderBy(asc(skids.skidNum));
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch skids'),
    };
  }
}

export async function getYardAuditSummaryAction(): Promise<
  ActionResult<YardAuditSummary>
> {
  try {
    await requireAuthenticatedUser();
    const [allNonTransit, confirmed, pending, inTransit] = await Promise.all([
      db
        .select({ value: count() })
        .from(skids)
        .where(sql`NOT ${isSkidInTransitCondition()}`),
      db
        .select({ value: count() })
        .from(skids)
        .where(
          and(
            sql`NOT ${isSkidInTransitCondition()}`,
            eq(skids.locationVerificationStatus, 'in_plant'),
            sql`UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT'`,
          ),
        ),
      db
        .select({ value: count() })
        .from(skids)
        .where(
          and(
            sql`NOT ${isSkidInTransitCondition()}`,
            sql`NOT (
              ${skids.locationVerificationStatus} = 'in_plant'
              AND UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT'
            )`,
          ),
        ),
      db
        .select({ value: count() })
        .from(skids)
        .where(isSkidInTransitCondition()),
    ]);

    return {
      success: true,
      data: {
        allNonTransit: Number(allNonTransit[0]?.value ?? 0),
        confirmed: Number(confirmed[0]?.value ?? 0),
        pending: Number(pending[0]?.value ?? 0),
        inTransit: Number(inTransit[0]?.value ?? 0),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load the yard audit'),
    };
  }
}

export async function listYardAuditSkidsAction(
  input: unknown,
): Promise<ActionResult<YardAuditSkidPage>> {
  const parsed = yardAuditListSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid yard audit page');
  }

  try {
    await requireAuthenticatedUser();
    const { section, query, page, pageSize } = parsed.data;
    const searchPattern = query ? `%${query}%` : null;
    const sectionCondition =
      section === 'confirmed'
        ? and(
            sql`NOT ${isSkidInTransitCondition()}`,
            eq(skids.locationVerificationStatus, 'in_plant'),
            sql`UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT'`,
          )
        : section === 'pending'
          ? and(
              sql`NOT ${isSkidInTransitCondition()}`,
              sql`NOT (
                ${skids.locationVerificationStatus} = 'in_plant'
                AND UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT'
              )`,
            )
          : isSkidInTransitCondition();

      const searchCondition = searchPattern
      ? or(
          ilike(skids.skidNum, searchPattern),
          ilike(sql`${skids.status}::text`, searchPattern),
          ilike(skids.currentLoc, searchPattern),
        )
      : undefined;

    const condition = and(sectionCondition, searchCondition);
    const [rows, totals] = await Promise.all([
      db
        .select({
          id: skids.id,
          skidNum: skids.skidNum,
          status: skids.status,
          currentLoc: skids.currentLoc,
          locationVerificationStatus: skids.locationVerificationStatus,
          isInTransit: isSkidInTransitCondition(),
        })
        .from(skids)
        .where(condition)
        .orderBy(asc(skids.skidNum))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      db.select({ value: count() }).from(skids).where(condition),
    ]);
    const total = Number(totals[0]?.value ?? 0);

    return {
      success: true,
      data: {
        skids: rows,
        total,
        page,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load yard audit skids'),
    };
  }
}

export async function resetYardAuditLocationsAction(
  input: unknown,
): Promise<ActionResult<null>> {
  const parsed = yardAuditResetSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid yard audit reset');
  }

  try {
    await requireAuthenticatedUser();
    const inTransit = isSkidInTransitCondition();
    await db
      .update(skids)
      .set({
        locationVerificationStatus: 'pending',
        currentLoc: parsed.data.force
          ? sql`CASE WHEN ${inTransit} THEN ${skids.currentLoc} ELSE 'pending' END`
          : 'pending',
      })
      .where(parsed.data.force ? undefined : sql`NOT ${inTransit}`);

    revalidateSkidViews();
    return { success: true, data: null };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to reset skid locations'),
    };
  }
}

export async function updateYardAuditLocationAction(
  input: unknown,
): Promise<ActionResult<YardAuditSkid>> {
  const parsed = yardAuditLocationSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid yard audit location');
  }

  try {
    await requireAuthenticatedUser();
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: skids.id,
          skidNum: skids.skidNum,
          status: skids.status,
          currentLoc: skids.currentLoc,
          locationVerificationStatus: skids.locationVerificationStatus,
        })
        .from(skids)
        .where(eq(skids.id, parsed.data.id))
        .for('update');

      if (!existing) return { error: 'This skid no longer exists.' };

      const [activeTransit] = await tx
        .select({ id: trips.id })
        .from(trips)
        .innerJoin(movements, eq(movements.id, trips.movementId))
        .where(
          and(
            eq(trips.status, 'in_transit'),
            eq(movements.status, 'in_progress'),
            or(
              eq(movements.skidIdOut, existing.id),
              eq(movements.skidIdIn, existing.id),
            ),
          ),
        )
        .limit(1);

      if (existing.status === 'in_transit' || activeTransit) {
        return {
          error: 'A skid in transit cannot be changed during a yard audit.',
        };
      }

      if (
        parsed.data.location === 'pending' &&
        existing.locationVerificationStatus !== 'in_plant'
      ) {
        return { error: 'This skid is not confirmed in the plant.' };
      }

      let nextLocation = 'pending';
      if (parsed.data.location === 'in_plant') {
        const [plant] = await tx
          .select({ geofenceName: geofenceZones.geofenceName })
          .from(geofenceZones)
          .where(
            and(
              eq(geofenceZones.type, 'plant'),
              sql`UPPER(TRIM(${geofenceZones.geofenceName})) = 'GASTECH PLANT'`,
            ),
          )
          .limit(1);

        if (!plant?.geofenceName?.trim()) {
          return {
            error: 'The GASTECH PLANT geofence is not configured.',
          };
        }
        nextLocation = plant.geofenceName.trim();
      }

      await tx
        .update(skids)
        .set({
          currentLoc: nextLocation,
          locationVerificationStatus: parsed.data.location,
        })
        .where(eq(skids.id, existing.id));

      await tx
        .update(skids)
        .set({ status: existing.status })
        .where(
          and(eq(skids.id, existing.id), ne(skids.status, existing.status)),
        );

      return {
        error: null,
        skid: {
          id: existing.id,
          skidNum: existing.skidNum,
          status: existing.status,
          currentLoc: nextLocation,
          locationVerificationStatus: parsed.data.location,
          isInTransit: false,
        },
      };
    });

    if (result.error) {
      return failedAction(result.error, 409, {
        code: 'YARD_AUDIT_UPDATE_REJECTED',
      });
    }

    revalidateSkidViews();
    if (!('skid' in result) || !result.skid) {
      return failedAction('This skid could not be updated.', 409, {
        code: 'YARD_AUDIT_UPDATE_FAILED',
      });
    }
    return { success: true, data: result.skid };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to update skid location'),
    };
  }
}

export async function searchSkidManagementItemsAction(input: unknown): Promise<
  ActionResult<{
    items: SkidManagementItem[];
    totalCount: number;
    page: number;
    pageSize: number;
    pageCount: number;
  }>
> {
  const parsed = skidManagementSearchSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid skid inventory search');
  }

  try {
    await requireAuthenticatedUser();
    const searchPattern = `%${parsed.data.query}%`;
    const searchCondition = or(
      ilike(skids.skidNum, searchPattern),
      ilike(skids.slugNum, searchPattern),
      ilike(skids.currentLoc, searchPattern),
    );
    const [countRow] = await db
      .select({ totalCount: count() })
      .from(skids)
      .where(searchCondition);
    const totalCount = countRow?.totalCount ?? 0;
    const pageCount = Math.ceil(totalCount / SKID_MANAGEMENT_PAGE_SIZE);
    const page = Math.min(parsed.data.page, Math.max(pageCount, 1));
    const items = await db
      .select({
        id: skids.id,
        skidNum: skids.skidNum,
        slugNum: skids.slugNum,
        currentLoc: skids.currentLoc,
        isNew: skids.isNew,
      })
      .from(skids)
      .where(searchCondition)
      .orderBy(asc(skids.skidNum))
      .limit(SKID_MANAGEMENT_PAGE_SIZE)
      .offset((page - 1) * SKID_MANAGEMENT_PAGE_SIZE);

    return {
      success: true,
      data: {
        items,
        totalCount,
        page,
        pageSize: SKID_MANAGEMENT_PAGE_SIZE,
        pageCount,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to load the skid inventory'),
    };
  }
}

export async function updateSkidManagementItemAction(
  input: unknown,
): Promise<ActionResult<SkidManagementItem>> {
  const parsed = updateSkidManagementSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid skid update data');
  }

  const slugNum = parsed.data.slugNum?.trim() || null;

  try {
    await requireAuthenticatedUser();
    const [existingSkid] = await db
      .select({ id: skids.id, currentLoc: skids.currentLoc })
      .from(skids)
      .where(eq(skids.id, parsed.data.id))
      .limit(1);

    if (!existingSkid) {
      return failedAction('This skid no longer exists.', 404, {
        code: 'SKID_NOT_FOUND',
      });
    }

    const locationKey = parsed.data.currentLoc.trim().toLocaleUpperCase();
    const [location] = await db
      .select({
        geofenceName: geofenceZones.geofenceName,
        type: geofenceZones.type,
      })
      .from(geofenceZones)
      .where(sql`UPPER(TRIM(${geofenceZones.geofenceName})) = ${locationKey}`)
      .limit(1);
    const currentLocationKey = existingSkid.currentLoc
      .trim()
      .toLocaleUpperCase();

    if (!location?.geofenceName?.trim() && locationKey !== currentLocationKey) {
      return failedAction(
        'Choose a location from the available geofence zones.',
        400,
        { code: 'INVALID_LOCATION', field: 'currentLoc' },
      );
    }

    const identifierConditions = [eq(skids.skidNum, parsed.data.skidNum)];
    if (slugNum) identifierConditions.push(eq(skids.slugNum, slugNum));
    const [conflictingSkid] = await db
      .select({ id: skids.id })
      .from(skids)
      .where(and(ne(skids.id, parsed.data.id), or(...identifierConditions)))
      .limit(1);

    if (conflictingSkid) {
      return failedAction(
        'That skid number or secondary number is already registered.',
        409,
        { code: 'SKID_IDENTIFIER_CONFLICT' },
      );
    }

    const [updatedSkid] = await db
      .update(skids)
      .set({
        skidNum: parsed.data.skidNum,
        slugNum,
        currentLoc:
          location?.geofenceName?.trim() ?? existingSkid.currentLoc.trim(),
        ...(locationKey !== currentLocationKey
          ? {
              locationVerificationStatus:
                location?.type === 'plant' && locationKey === 'GASTECH PLANT'
                  ? ('in_plant' as const)
                  : ('pending' as const),
            }
          : {}),
        isNew: parsed.data.isNew,
      })
      .where(eq(skids.id, parsed.data.id))
      .returning({
        id: skids.id,
        skidNum: skids.skidNum,
        slugNum: skids.slugNum,
        currentLoc: skids.currentLoc,
        isNew: skids.isNew,
      });

    if (!updatedSkid) {
      return failedAction('This skid no longer exists.', 404, {
        code: 'SKID_NOT_FOUND',
      });
    }

    revalidateSkidViews();
    return { success: true, data: updatedSkid };
  } catch (error) {
    if (databaseErrorCode(error) === '23505') {
      return failedAction(
        'That skid number or secondary number is already registered.',
        409,
        { code: 'SKID_IDENTIFIER_CONFLICT' },
      );
    }

    return {
      success: false,
      error: actionError(error, 'Failed to update skid'),
    };
  }
}

export async function permanentlyDeleteSkidAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsedId = z.string().uuid().safeParse(input);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid skid ID');
  }

  try {
    await requireAuthenticatedUser();
    const [existingSkid] = await db
      .select({ id: skids.id })
      .from(skids)
      .where(eq(skids.id, parsedId.data))
      .limit(1);

    if (!existingSkid) {
      return failedAction('This skid no longer exists.', 404, {
        code: 'SKID_NOT_FOUND',
      });
    }

    const [movementReference] = await db
      .select({ id: movements.id })
      .from(movements)
      .where(
        or(
          eq(movements.skidIdOut, parsedId.data),
          eq(movements.skidIdIn, parsedId.data),
        ),
      )
      .limit(1);

    if (movementReference) {
      return failedAction(
        'This skid has movement history and cannot be permanently deleted.',
        409,
        { code: 'SKID_HAS_MOVEMENT_HISTORY' },
      );
    }

    const [deletedSkid] = await db
      .delete(skids)
      .where(eq(skids.id, parsedId.data))
      .returning({ id: skids.id });

    if (!deletedSkid) {
      return failedAction('This skid no longer exists.', 404, {
        code: 'SKID_NOT_FOUND',
      });
    }

    revalidateSkidViews();
    return { success: true, data: deletedSkid };
  } catch (error) {
    if (databaseErrorCode(error) === '23503') {
      return failedAction(
        'This skid has movement history and cannot be permanently deleted.',
        409,
        { code: 'SKID_HAS_MOVEMENT_HISTORY' },
      );
    }

    return {
      success: false,
      error: actionError(error, 'Failed to delete skid'),
    };
  }
}

export async function listDispatchSkidsAction(): Promise<
  ActionResult<{ id: string; skidNum: string }[]>
> {
  try {
    await requireAuthenticatedUser();
    const rows = await db
      .select({ id: skids.id, skidNum: skids.skidNum })
      .from(skids)
      .innerJoin(
        geofenceZones,
        sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .where(
        and(
          ne(skids.status, 'maintenance'),
          ne(skids.status, 'in_transit'),
          eq(skids.state, 'loaded'),
          isNull(skids.customerId),
          eq(geofenceZones.type, 'plant'),
          or(
            eq(skids.locationVerificationStatus, 'in_plant'),
            isNull(skids.locationVerificationStatus),
          ),
        ),
      )
      .orderBy(asc(skids.skidNum));

    return { success: true, data: rows };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch dispatch skids'),
    };
  }
}

export async function searchPlantStatusSkidsAction(
  query: unknown,
): Promise<ActionResult<PlantStatusSkidOption[]>> {
  const parsed = plantSkidSearchSchema.safeParse(query);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid skid search');
  }

  try {
    await requireAuthenticatedUser();
    const data = await db
      .select({
        id: skids.id,
        customerId: skids.customerId,
        customerName: customers.name,
        skidNum: skids.skidNum,
        status: skids.status,
        state: skids.state,
        isForWashing: skids.isForWashing,
        isNew: skids.isNew,
        maintenanceNote: skids.maintenanceNote,
        plantStatusPriority: skids.plantStatusPriority,
      })
      .from(skids)
      .leftJoin(customers, eq(skids.customerId, customers.id))
      .leftJoin(
        geofenceZones,
        sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${geofenceZones.geofenceName})) AND ${geofenceZones.type} = 'plant'`,
      )
      .where(
        and(
          ilike(skids.skidNum, `%${parsed.data}%`),
          eq(geofenceZones.type, 'plant'),
          sql`UPPER(TRIM(${geofenceZones.geofenceName})) = 'GASTECH PLANT'`,
          sql`UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT'`,
        ),
      )
      .orderBy(asc(skids.skidNum))
      .limit(10);

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to search plant skids'),
    };
  }
}

export async function listMaintenanceSkidsAction(): Promise<
  ActionResult<Skid[]>
> {
  try {
    await requireAuthenticatedUser();
    const rows = await db
      .select({ skid: skids })
      .from(skids)
      .leftJoin(
        movements,
        and(
          eq(movements.skidIdOut, skids.id),
          eq(movements.status, 'in_progress'),
        ),
      )
      .where(
        and(
          eq(skids.status, 'maintenance'),
          isNull(skids.customerId),
          isNull(movements.id),
          sql`UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT'`,
          or(
            eq(skids.locationVerificationStatus, 'in_plant'),
            isNull(skids.locationVerificationStatus),
          ),
        ),
      )
      .orderBy(asc(skids.skidNum));

    return { success: true, data: rows.map((row) => row.skid) };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch maintenance skids'),
    };
  }
}

export async function listReturnableSkidsAction(movementId: unknown): Promise<
  ActionResult<
    {
      id: string;
      skidNum: string;
      locationGroup: 'customer' | 'plant' | 'pending';
    }[]
  >
> {
  const parsedId = z.string().uuid().safeParse(movementId);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid movement ID');
  }

  try {
    await requireAuthenticatedUser();
    const data = await db
      .select({
        id: skids.id,
        skidNum: skids.skidNum,
        locationGroup: sql<'customer' | 'plant' | 'pending'>`
          CASE
            WHEN ${skids.locationVerificationStatus} = 'pending' THEN 'pending'
            WHEN UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT' THEN 'plant'
            ELSE 'customer'
          END
        `,
      })
      .from(movements)
      .innerJoin(
        inboundTrips,
        and(
          eq(inboundTrips.movementId, movements.id),
          eq(inboundTrips.direction, 'inbound'),
        ),
      )
      .innerJoin(
        skids,
        or(
          and(
            eq(skids.status, 'at_customer'),
            or(
              and(
                sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${inboundTrips.origin}))`,
                or(
                  eq(skids.locationVerificationStatus, 'in_plant'),
                  isNull(skids.locationVerificationStatus),
                ),
              ),
              and(
                eq(skids.locationVerificationStatus, 'in_plant'),
                sql`UPPER(TRIM(${skids.currentLoc})) = 'GASTECH PLANT'`,
              ),
            ),
          ),
          and(
            eq(movements.type, 'dispatch'),
            eq(skids.id, movements.skidIdOut),
            eq(skids.status, 'in_transit'),
            sql`UPPER(TRIM(${skids.currentLoc})) = UPPER(TRIM(${inboundTrips.origin}))`,
          ),
          and(
            eq(movements.type, 'pickup'),
            eq(skids.id, movements.skidIdIn),
            eq(skids.status, 'in_transit'),
          ),
          and(
            eq(skids.locationVerificationStatus, 'pending'),
            ne(skids.status, 'in_transit'),
          ),
        ),
      )
      .leftJoin(
        activeSkidMovements,
        and(
          eq(activeSkidMovements.status, 'in_progress'),
          ne(activeSkidMovements.id, movements.id),
          eq(activeSkidMovements.skidIdIn, skids.id),
        ),
      )
      .where(
        and(
          eq(movements.id, parsedId.data),
          eq(movements.status, 'in_progress'),
          inArray(movements.type, ['dispatch', 'pickup']),
          isNull(activeSkidMovements.id),
        ),
      )
      .orderBy(asc(skids.skidNum));

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch returnable skids'),
    };
  }
}
