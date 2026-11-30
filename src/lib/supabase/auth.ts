import type { User } from '@supabase/supabase-js';
import { cache } from 'react';
import { createSupabaseServerClient } from './server';

export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();

  if (
    error &&
    (error.name === 'AuthRetryableFetchError' ||
      (typeof error.status === 'number' && error.status >= 500))
  ) {
    throw new Error(`Unable to verify the Supabase session: ${error.message}`);
  }

  return data.user;
});

export async function requireAuthenticatedUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    throw Object.assign(new Error('Authentication is required'), {
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  }

  return user;
}

export function isAdminEmail(email: string | undefined): boolean {
  const adminEmails = process.env.ADMIN_EMAILS?.split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return Boolean(email && adminEmails?.includes(email.toLowerCase()));
}

export async function requireAdminUser(): Promise<User> {
  const user = await requireAuthenticatedUser();

  if (!process.env.ADMIN_EMAILS?.trim()) {
    throw Object.assign(new Error('ADMIN_EMAILS is not configured'), {
      status: 503,
      code: 'ADMIN_CONFIGURATION_REQUIRED',
    });
  }

  if (!isAdminEmail(user.email)) {
    throw Object.assign(new Error('Administrator access is required'), {
      status: 403,
      code: 'FORBIDDEN',
    });
  }

  return user;
}

export async function authenticatedApiError(): Promise<Response | null> {
  const user = await getCurrentUser();
  return user
    ? null
    : Response.json({ error: 'Authentication is required' }, { status: 401 });
}
