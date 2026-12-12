import type { AiConfigurationFormProps } from './types';

const inputClassName =
  'mt-1 min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)]';

export function AiConfigurationForm({
  form,
  formTitle,
  presetOptions,
  apiKeyLabel,
  apiKeyRequired,
  showApiKey,
  priorityDisabled,
  saveDisabled,
  saveLabel,
  showDraftTestButton,
  draftTestDisabled,
  draftTestLabel,
  showCancelEditButton,
  cancelEditDisabled,
  draftTestStatus,
  onSave,
  onPresetChange,
  onProviderChange,
  onModelChange,
  onEndpointUrlChange,
  onApiKeyChange,
  onPriorityChange,
  onActiveChange,
  onToggleApiKeyVisibility,
  onTestDraft,
  onCancelEdit,
}: AiConfigurationFormProps) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
      <h2 className="text-lg font-bold">{formTitle}</h2>
      <form onSubmit={onSave} className="mt-4 grid gap-4">
        <label className="text-sm font-semibold">
          Provider preset
          <select
            className={inputClassName}
            value={form.preset}
            disabled={saveDisabled}
            onChange={(event) => onPresetChange(event.target.value)}
          >
            {presetOptions.map(({ id }) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            Provider
            <input
              className={inputClassName}
              maxLength={100}
              required
              value={form.provider}
              disabled={saveDisabled}
              onChange={(event) => onProviderChange(event.target.value)}
            />
          </label>
          <label className="text-sm font-semibold">
            Model
            <input
              className={inputClassName}
              maxLength={200}
              placeholder="gemini-2.5-flash"
              required
              value={form.model}
              disabled={saveDisabled}
              onChange={(event) => onModelChange(event.target.value)}
            />
          </label>
        </div>

        <label className="text-sm font-semibold">
          Endpoint URL
          <input
            className={inputClassName}
            maxLength={500}
            placeholder="https://api.example.com/v1/chat/completions"
            required
            type="url"
            value={form.endpointUrl}
            disabled={saveDisabled}
            onChange={(event) => onEndpointUrlChange(event.target.value)}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <label className="text-sm font-semibold">
            {apiKeyLabel}
            <span className="mt-1 flex">
              <input
                className="min-h-11 min-w-0 flex-1 rounded-l-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)]"
                autoComplete="new-password"
                required={apiKeyRequired}
                type={showApiKey ? 'text' : 'password'}
                value={form.apiKey}
                disabled={saveDisabled}
                onChange={(event) => onApiKeyChange(event.target.value)}
              />
              <button
                type="button"
                className="min-h-11 rounded-r-lg border border-l-0 border-[var(--border)] px-3 text-xs font-semibold"
                aria-pressed={showApiKey}
                onClick={onToggleApiKeyVisibility}
              >
                {showApiKey ? 'Hide' : 'Show'}
              </button>
            </span>
          </label>
          <label className="text-sm font-semibold">
            Priority
            <input
              className={inputClassName}
              type="number"
              min={1}
              step={1}
              required
              value={form.priority}
              disabled={priorityDisabled}
              onChange={(event) => onPriorityChange(event.target.value)}
            />
          </label>
        </div>

        <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={form.active}
            disabled={saveDisabled}
            onChange={(event) => onActiveChange(event.target.checked)}
          />
          Active
        </label>

        <div className="flex flex-wrap gap-3">
          <button
            className="min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-white disabled:opacity-60"
            disabled={saveDisabled}
            type="submit"
          >
            {saveLabel}
          </button>
          {showDraftTestButton ? (
            <button
              className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold disabled:opacity-60"
              disabled={draftTestDisabled}
              onClick={onTestDraft}
              type="button"
            >
              {draftTestLabel}
            </button>
          ) : null}
          {showCancelEditButton ? (
            <button
              className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold"
              disabled={cancelEditDisabled}
              onClick={onCancelEdit}
              type="button"
            >
              Cancel edit
            </button>
          ) : null}
        </div>
        {draftTestStatus ? (
          <p
            role="status"
            className={`text-sm ${
              draftTestStatus.kind === 'success'
                ? 'text-[var(--success)]'
                : 'text-[var(--critical)]'
            }`}
          >
            {draftTestStatus.message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
