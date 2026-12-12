import type { ReactNode } from 'react';

export type PageShellProps = {
  children?: ReactNode;
  eyebrow?: string;
  title?: string;
  description?: string;
};

export function PageShell({
  children,
  eyebrow = '',
  title = '',
  description = '',
}: PageShellProps) {
  return (
    <main className="px-3 py-3 text-[var(--fg)] sm:px-6 sm:py-6 print:px-0 print:py-0">
      <div className="mx-auto w-full max-w-[1200px]">
        {eyebrow || title || description ? (
          <header className="mb-5 print:hidden">
            {eyebrow ? (
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--brand)]">
                {eyebrow}
              </p>
            ) : null}
            {title ? (
              <h1 className="mt-1 text-3xl font-bold tracking-tight">
                {title}
              </h1>
            ) : null}
            {description ? (
              <p className="mt-1.5 max-w-2xl text-sm text-[var(--muted)]">
                {description}
              </p>
            ) : null}
          </header>
        ) : null}
        {children}
      </div>
    </main>
  );
}
