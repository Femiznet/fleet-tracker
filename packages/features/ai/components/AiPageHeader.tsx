import type { AiPageHeaderProps } from './types';

export function AiPageHeader({
  eyebrow,
  title,
  description,
}: AiPageHeaderProps) {
  return (
    <header className="mb-6">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
        {eyebrow}
      </p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
        {description}
      </p>
    </header>
  );
}
