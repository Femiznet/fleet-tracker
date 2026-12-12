import { ConfigurationCard } from './ConfigurationCard';
import type { SavedConfigurationsListProps } from './types';

export function SavedConfigurationsList({
  configurations,
  onMoveConfiguration,
  onToggleConfiguration,
  onEditConfiguration,
  onTestConfiguration,
  onDeleteConfiguration,
}: SavedConfigurationsListProps) {
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-bold">Saved configurations</h2>
      {configurations.length === 0 ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)]">
          No AI configurations yet.
        </p>
      ) : (
        configurations.map((row) => (
          <ConfigurationCard
            key={row.configuration.id}
            row={row}
            onMoveConfiguration={onMoveConfiguration}
            onToggleConfiguration={onToggleConfiguration}
            onEditConfiguration={onEditConfiguration}
            onTestConfiguration={onTestConfiguration}
            onDeleteConfiguration={onDeleteConfiguration}
          />
        ))
      )}
    </section>
  );
}
