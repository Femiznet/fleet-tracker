'use server';

import { sql } from 'drizzle-orm';
import {
  actionError,
  failedAction,
  invalidActionInput,
  type ActionResult,
  unavailableAction,
} from '@/actions/action-result';
import {
  createCustomer,
  createCustomerSchema,
  customerIdSchema,
  customersFeatureAvailable,
  customersFeatureUnavailableResponse,
  deleteCustomer,
  findCustomerById,
  listCustomers,
  updateCustomer,
  updateCustomerSchema,
} from '@/generated/customers-feature';
import { db } from '@fleet/database';
import {
  customers,
  geofenceZones,
  type Customer,
} from '@fleet/database/schema';
import { revalidatePath } from 'next/cache';
import {
  requireAdminUser,
  requireAuthenticatedUser,
} from '@/lib/supabase/auth';
import { z } from 'zod';

const dispatchModeSchema = z.enum(['manual', 'automatic']);

async function requireCustomerWriteAccess(
  mode: Customer['whatsappDispatchMode'] | undefined,
) {
  if (mode === 'automatic') {
    await requireAdminUser();
    return;
  }

  await requireAuthenticatedUser();
}

export async function listCustomersAction(): Promise<ActionResult<Customer[]>> {
  if (!customersFeatureAvailable) {
    return unavailableAction(customersFeatureUnavailableResponse);
  }

  try {
    await requireAuthenticatedUser();
    return { success: true, data: await listCustomers() };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch customers'),
    };
  }
}

export async function getCustomerAction(
  id: unknown,
): Promise<ActionResult<Customer>> {
  if (!customersFeatureAvailable) {
    return unavailableAction(customersFeatureUnavailableResponse);
  }

  const parsedId = customerIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid customer ID');
  }

  try {
    await requireAuthenticatedUser();
    const data = await findCustomerById(parsedId.data);
    if (!data) {
      return failedAction('Customer not found', 404);
    }

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch customer'),
    };
  }
}

export async function createCustomerAction(
  input: unknown,
): Promise<ActionResult<Customer>> {
  if (!customersFeatureAvailable) {
    return unavailableAction(customersFeatureUnavailableResponse);
  }

  const parsed = createCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid customer data');
  }

  try {
    await requireCustomerWriteAccess(parsed.data.whatsappDispatchMode);
    const data = await createCustomer(parsed.data);
    if (!data) {
      return failedAction('Customer was not created', 500);
    }

    revalidatePath('/customers');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to create customer'),
    };
  }
}

export async function updateCustomerAction(
  id: unknown,
  input: unknown,
): Promise<ActionResult<Customer>> {
  if (!customersFeatureAvailable) {
    return unavailableAction(customersFeatureUnavailableResponse);
  }

  const parsedId = customerIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid customer ID');
  }

  const parsed = updateCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return invalidActionInput(parsed.error, 'Invalid customer data');
  }

  try {
    await requireCustomerWriteAccess(parsed.data.whatsappDispatchMode);
    const data = await updateCustomer(parsedId.data, parsed.data);
    if (!data) {
      return failedAction('Customer not found', 404);
    }

    revalidatePath('/customers');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to update customer'),
    };
  }
}

export async function setAllCustomersDispatchModeAction(mode: unknown): Promise<
  ActionResult<{
    mode: Customer['whatsappDispatchMode'];
    updatedCount: number;
  }>
> {
  if (!customersFeatureAvailable) {
    return unavailableAction(customersFeatureUnavailableResponse);
  }

  const parsedMode = dispatchModeSchema.safeParse(mode);
  if (!parsedMode.success) {
    return invalidActionInput(parsedMode.error, 'Invalid dispatch mode');
  }

  try {
    await requireCustomerWriteAccess(parsedMode.data);
    const updated = await db
      .update(customers)
      .set({ whatsappDispatchMode: parsedMode.data })
      .returning({ id: customers.id });

    revalidatePath('/customers');
    return {
      success: true,
      data: { mode: parsedMode.data, updatedCount: updated.length },
    };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to update customer dispatch modes'),
    };
  }
}

export async function deleteCustomerAction(
  id: unknown,
): Promise<ActionResult<Customer>> {
  if (!customersFeatureAvailable) {
    return unavailableAction(customersFeatureUnavailableResponse);
  }

  const parsedId = customerIdSchema.safeParse(id);
  if (!parsedId.success) {
    return invalidActionInput(parsedId.error, 'Invalid customer ID');
  }

  try {
    await requireAuthenticatedUser();
    const data = await deleteCustomer(parsedId.data);
    if (!data) {
      return failedAction('Customer not found', 404);
    }

    revalidatePath('/customers');
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to delete customer'),
    };
  }
}

export async function listCustomersByGeofenceTypeAction(
  geofenceType: string,
): Promise<ActionResult<Customer[]>> {
  try {
    await requireAuthenticatedUser();
    const rows = await db
      .select({ customer: customers })
      .from(customers)
      .innerJoin(
        geofenceZones,
        sql`UPPER(TRIM(${customers.geofenceName})) = UPPER(TRIM(${geofenceZones.geofenceName}))`,
      )
      .where(sql`${geofenceZones.type} = ${geofenceType}::geofence_zone_type`);

    const data = rows.map((row) => row.customer);
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: actionError(error, 'Failed to fetch customers'),
    };
  }
}
