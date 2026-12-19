import type { ConfigurationCardProps } from './types';

export function ConfigurationCard({
  row,
  onMoveConfiguration,
  onToggleConfiguration,
  onEditConfiguration,
  onTestConfiguration,
  onDeleteConfiguration,
}: ConfigurationCardProps) {
  const {
    configuration,
    testStatus,
    moveUpDisabled,
    moveDownDisabled,
    toggleDisabled,
    toggleLabel,
    editDisabled,
    testDisabled,
    testLabel,
    deleteDisabled,
  } = row;

  return (
    <article className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-bold">{configuration.provider}</h3>
          <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs">
            Priority {configuration.priority}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              configuration.active
                ? 'bg-[var(--success)]/10 text-[var(--success)]'
                : 'bg-[var(--surface)] text-[var(--muted)]'
            }`}
          >
            {configuration.active ? 'Active' : 'Inactive'}
          </span>
        </div>
        <p className="mt-1 break-all text-sm text-[var(--muted)]">
          {configuration.model} · {configuration.endpointUrl}
        </p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          API key {configuration.keyHint}
        </p>
        {testStatus ? (
          <p
            role="status"
            className={`mt-2 text-sm ${
              testStatus.kind === 'success'
                ? 'text-[var(--success)]'
                : 'text-[var(--critical)]'
            }`}
          >
            {testStatus.message}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-label={`Move ${configuration.provider} up`}
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50"
          disabled={moveUpDisabled}
          onClick={() => onMoveConfiguration(configuration.id, 'up')}
        >
          Up
        </button>
        <button
          type="button"
          aria-label={`Move ${configuration.provider} down`}
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50"
          disabled={moveDownDisabled}
          onClick={() => onMoveConfiguration(configuration.id, 'down')}
        >
          Down
        </button>
        <button
          type="button"
          aria-pressed={configuration.active}
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm"
          disabled={toggleDisabled}
          onClick={() => onToggleConfiguration(configuration.id)}
        >
          {toggleLabel}
        </button>
        <button
          type="button"
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm"
          disabled={editDisabled}
          onClick={() => onEditConfiguration(configuration)}
        >
          Edit
        </button>
        <button
          type="button"
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm"
          disabled={testDisabled}
          onClick={() => onTestConfiguration(configuration.id)}
        >
          {testLabel}
        </button>
        <button
          type="button"
          className="min-h-10 rounded-lg border border-[var(--critical)]/50 px-3 text-sm text-[var(--critical)]"
          disabled={deleteDisabled}
          onClick={() => onDeleteConfiguration(configuration.id)}
        >
          Delete
        </button>
      </div>
    </article>
  );
}
