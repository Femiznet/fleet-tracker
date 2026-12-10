'use client';

import { useActionState } from 'react';
import { setPasswordAction, type SignInState } from '@/actions/auth';
import { PendingButton } from '@/components/ui/pending-button';

const initialState: SignInState = {};

export function SetPasswordForm() {
  const [state, formAction, isPending] = useActionState(
    setPasswordAction,
    initialState,
  );

  return (
    <form action={formAction} className="mt-6 grid gap-4">
      <label className="grid gap-1.5 text-sm" htmlFor="password">
        New password
        <input
          autoComplete="new-password"
          className="min-h-11 rounded-xl border bg-[var(--input-bg)] px-3"
          id="password"
          minLength={8}
          maxLength={128}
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
        pendingLabel="Saving..."
        idleLabel="Set password"
        className="min-h-11 rounded-xl bg-[var(--brand)] px-4 font-bold text-[var(--brand-foreground)] disabled:opacity-60"
        type="submit"
      />
    </form>
  );
}
