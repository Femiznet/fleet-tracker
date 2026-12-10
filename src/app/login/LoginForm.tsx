'use client';

import { useActionState } from 'react';
import { signInAction, type SignInState } from '@/actions/auth';
import { PendingButton } from '@/components/ui/pending-button';

const initialState: SignInState = {};

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    initialState,
  );

  return (
    <form action={formAction} className="mt-6 grid gap-4">
      <label className="grid gap-1.5 text-sm" htmlFor="email">
        Email
        <input
          autoComplete="email"
          className="min-h-11 rounded-xl border bg-[var(--input-bg)] px-3"
          id="email"
          name="email"
          required
          type="email"
        />
      </label>
      <label className="grid gap-1.5 text-sm" htmlFor="password">
        Password
        <input
          autoComplete="current-password"
          className="min-h-11 rounded-xl border bg-[var(--input-bg)] px-3"
          id="password"
          name="password"
          required
          type="password"
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-[var(--destructive)]">
          {state.error}
        </p>
      ) : null}
      <PendingButton
        pending={isPending}
        pendingLabel="Signing in..."
        idleLabel="Sign in"
        className="min-h-11 rounded-xl bg-[var(--brand)] px-4 font-bold text-[var(--brand-foreground)] disabled:opacity-60"
        type="submit"
      />
    </form>
  );
}
