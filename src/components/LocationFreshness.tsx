type LocationFreshnessProps = {
  source: 'gps' | 'manual' | null;
  updatedAt: Date | string | null;
};

function formatUpdatedAt(updatedAt: Date | string) {
  const date = updatedAt instanceof Date ? updatedAt : new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function LocationFreshness({
  source,
  updatedAt,
}: LocationFreshnessProps) {
  if (!source) return null;

  const formattedUpdatedAt =
    updatedAt === null ? null : formatUpdatedAt(updatedAt);
  const sourceLabel =
    source === 'manual' ? 'Manual confirmation' : 'GPS location';

  return (
    <span className="mt-1 block text-xs text-[var(--muted)]">
      {sourceLabel}
      {formattedUpdatedAt ? ` · Updated ${formattedUpdatedAt}` : null}
    </span>
  );
}
