'use server';

import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  isCloudflareTestAuthEnabled,
  signInWithLocalTestAccount,
  signOutLocalTestAccount,
} from '@/lib/supabase/local-test-auth';

export type SignInState = {
  error?: string;
};

export async function signInAction(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) {
    return { error: 'Enter your email and password.' };
  }

  const localSignIn = await signInWithLocalTestAccount(email, password);
  if (localSignIn === 'signed-in') redirect('/');
  if (localSignIn === 'invalid') {
    return { error: 'Unable to sign in with those credentials.' };
  }
  if (isCloudflareTestAuthEnabled()) {
    return { error: 'Test sign-in is unavailable for this hostname.' };
  }

  const supabase = await createSupabaseServerClient({ writableCookies: true });
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: 'Unable to sign in with those credentials.' };
  }

  redirect('/');
}

export async function signOutAction(): Promise<void> {
  if (await signOutLocalTestAccount()) redirect('/login');
  if (isCloudflareTestAuthEnabled()) redirect('/login');

  const supabase = await createSupabaseServerClient({ writableCookies: true });
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(`Unable to sign out: ${error.message}`);
  }

  redirect('/login');
}

export async function setPasswordAction(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  if (isCloudflareTestAuthEnabled()) {
    return { error: 'Password changes are unavailable for the test account.' };
  }

  const password = String(formData.get('password') ?? '');
  if (password.length < 8 || password.length > 128) {
    return { error: 'Use a password between 8 and 128 characters.' };
  }

  await requireAuthenticatedUser();
  const supabase = await createSupabaseServerClient({ writableCookies: true });
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: 'Unable to set your password. Please try again.' };
  }

  redirect('/');
}
