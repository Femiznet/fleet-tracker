import type { HTMLAttributes } from 'react';

export function Skeleton({
  className = '',
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      aria-hidden="true"
      className={`motion-safe:animate-pulse rounded-md bg-[var(--surface-strong)] ${className}`}
      {...props}
    />
  );
}
