'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Spinner } from './spinner';

type PendingButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  pending: boolean;
  pendingLabel: ReactNode;
  idleLabel: ReactNode;
};

export function PendingButton({
  pending,
  pendingLabel,
  idleLabel,
  disabled,
  className = '',
  'aria-label': ariaLabel,
  ...props
}: PendingButtonProps) {
  return (
    <button
      {...props}
      type={props.type ?? 'button'}
      aria-busy={pending}
      aria-label={ariaLabel}
      disabled={pending || disabled}
      className={`inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      {pending ? (
        <>
          <Spinner
            label={typeof pendingLabel === 'string' ? pendingLabel : 'Working'}
          />
          {pendingLabel}
        </>
      ) : (
        idleLabel
      )}
    </button>
  );
}
