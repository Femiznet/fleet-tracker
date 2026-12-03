import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '@fleet/database';
import { customers } from '@fleet/database/schema';
import { customerSkidLoadings } from '@fleet/database/schema';
import type {
  CreateCustomerSkidLoadingInput,
  UpdateCustomerSkidLoadingInput,
} from './validator';

export type {
  CreateCustomerSkidLoadingInput,
  CustomerSkidLoadingState,
  UpdateCustomerSkidLoadingInput,
} from './validator';

export class CustomerSkidLoadingError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'CustomerSkidLoadingError';
  }
}

function isUniqueViolation(error: unknown): boolean {
  return getDatabaseErrorCode(error) === '23505';
}

function getDatabaseErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  if ('code' in error && typeof error.code === 'string') return error.code;
  if (
    'cause' in error &&
    error.cause &&
    typeof error.cause === 'object' &&
    'code' in error.cause &&
    typeof error.cause.code === 'string'
  ) {
    return error.cause.code;
  }
  return undefined;
}

export async function getCustomerSkidLoadings(includeHistory = false) {
  const query = db
    .select({
      id: customerSkidLoadings.id,
      customerId: customerSkidLoadings.customerId,
      customerName: sql<
        string | null
      >`COALESCE(${customerSkidLoadings.customerName}, ${customers.name})`,
      skidNum: customerSkidLoadings.skidNum,
      state: customerSkidLoadings.state,
      arrivedAt: customerSkidLoadings.arrivedAt,
      loadedAt: customerSkidLoadings.loadedAt,
      dispatchedAt: customerSkidLoadings.dispatchedAt,
    })
    .from(customerSkidLoadings)
    .leftJoin(customers, eq(customerSkidLoadings.customerId, customers.id));

  if (includeHistory) {
    return query.orderBy(desc(customerSkidLoadings.arrivedAt));
  }

  return query
    .where(isNull(customerSkidLoadings.dispatchedAt))
    .orderBy(desc(customerSkidLoadings.arrivedAt));
}

export async function createCustomerSkidLoading(
  input: CreateCustomerSkidLoadingInput,
) {
  const [existingLoading] = await db
    .select({ id: customerSkidLoadings.id })
    .from(customerSkidLoadings)
    .where(
      and(
        isNull(customerSkidLoadings.dispatchedAt),
        sql`lower(btrim(${customerSkidLoadings.skidNum})) = lower(btrim(${input.skidNum}))`,
      ),
    )
    .limit(1);

  if (existingLoading) {
    throw new CustomerSkidLoadingError(
      'This customer skid already has an active plant loading',
      409,
    );
  }

  try {
    const state = input.state ?? 'empty';
    const [loading] = await db
      .insert(customerSkidLoadings)
      .values({
        customerId: null,
        customerName: input.customerName.trim(),
        skidNum: input.skidNum.trim(),
        state,
        ...(state === 'loaded' ? { loadedAt: new Date() } : {}),
      })
      .returning();

    return loading;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new CustomerSkidLoadingError(
        'This customer skid already has an active plant loading',
        409,
      );
    }
    throw error;
  }
}

export async function getLastDispatchedCustomerName(skidNum: string) {
  const [loading] = await db
    .select({
      customerName: sql<
        string | null
      >`COALESCE(${customerSkidLoadings.customerName}, ${customers.name})`,
    })
    .from(customerSkidLoadings)
    .leftJoin(customers, eq(customerSkidLoadings.customerId, customers.id))
    .where(
      and(
        sql`lower(btrim(${customerSkidLoadings.skidNum})) = lower(btrim(${skidNum}))`,
        isNotNull(customerSkidLoadings.dispatchedAt),
      ),
    )
    .orderBy(desc(customerSkidLoadings.dispatchedAt))
    .limit(1);

  return loading?.customerName ?? null;
}

export async function updateCustomerSkidLoading(
  id: string,
  input: UpdateCustomerSkidLoadingInput,
) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(customerSkidLoadings)
      .where(eq(customerSkidLoadings.id, id))
      .for('update');

    if (!existing) {
      throw new CustomerSkidLoadingError(
        'Customer skid loading not found',
        404,
      );
    }

    if (existing.dispatchedAt) {
      throw new CustomerSkidLoadingError(
        'A dispatched customer skid loading cannot be changed',
        409,
      );
    }

    const nextState = input.state ?? existing.state;

    const [updated] = await tx
      .update(customerSkidLoadings)
      .set({
        state: nextState,
        ...(nextState === 'loaded' && !existing.loadedAt
          ? { loadedAt: new Date() }
          : {}),
      })
      .where(
        and(
          eq(customerSkidLoadings.id, id),
          isNull(customerSkidLoadings.dispatchedAt),
        ),
      )
      .returning();

    return updated;
  });
}

export async function deleteCustomerSkidLoading(id: string) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(customerSkidLoadings)
      .where(eq(customerSkidLoadings.id, id))
      .for('update');

    if (!existing) {
      throw new CustomerSkidLoadingError(
        'Customer skid loading not found',
        404,
      );
    }

    if (existing.dispatchedAt) {
      throw new CustomerSkidLoadingError(
        'A dispatched customer skid loading cannot be deleted',
        409,
      );
    }

    if (existing.state === 'loaded') {
      throw new CustomerSkidLoadingError(
        'A loaded customer skid must be dispatched, not deleted',
        409,
      );
    }

    const [deleted] = await tx
      .delete(customerSkidLoadings)
      .where(
        and(
          eq(customerSkidLoadings.id, id),
          isNull(customerSkidLoadings.dispatchedAt),
        ),
      )
      .returning();

    if (!deleted) {
      throw new CustomerSkidLoadingError(
        'Customer skid loading could not be deleted',
        409,
      );
    }

    return deleted;
  });
}

export async function dispatchCustomerSkidLoading(id: string) {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT dispatch_customer_skid_loading(${id}::uuid)
      `);

      const [updated] = await tx
        .select()
        .from(customerSkidLoadings)
        .where(eq(customerSkidLoadings.id, id));

      if (!updated) {
        throw new Error(
          'Dispatched customer skid loading could not be retrieved',
        );
      }

      return updated;
    });
  } catch (error) {
    const code = getDatabaseErrorCode(error);
    if (code === 'P1001') {
      throw new CustomerSkidLoadingError(
        'Customer skid loading not found',
        404,
      );
    }
    if (code === 'P1002') {
      throw new CustomerSkidLoadingError(
        'Customer skid loading has already been dispatched',
        409,
      );
    }
    if (code === 'P1003') {
      throw new CustomerSkidLoadingError(
        'Customer skid must be loaded before it can be dispatched',
        409,
      );
    }
    throw error;
  }
}
