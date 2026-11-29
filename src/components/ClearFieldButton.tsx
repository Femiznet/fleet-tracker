'use client';

import { X } from 'lucide-react';

export function ClearFieldButton({
  label,
  onClick,
  disabled = false,
  stopPropagation = false,
  className = '',
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  stopPropagation?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        if (stopPropagation) event.stopPropagation();
        onClick();
      }}
      className={`absolute inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--muted)] transition-colors hover:bg-[var(--bg)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <X aria-hidden="true" size={15} strokeWidth={2} />
    </button>
  );
}
