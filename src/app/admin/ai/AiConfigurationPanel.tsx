'use client';

import { useState, useTransition, type FormEvent } from 'react';
import {
  deleteAiConfiguration,
  swapAiConfigurationPriority,
  testAiConfiguration,
  testUpdateParserAction,
  upsertAiConfiguration,
} from '@/actions/admin/ai-configuration';
import type { AiConfigurationDto } from '@/lib/ai-configuration/ai-configuration-store';
import type { AiUpdateParserResult } from '@/generated/messages-feature';

const presets = {
  'Google Gemini': {
    provider: 'Google Gemini',
    endpointUrl:
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  },
  Groq: {
    provider: 'Groq',
    endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
  },
  OpenRouter: {
    provider: 'OpenRouter',
    endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
  },
  Custom: { provider: 'Custom', endpointUrl: '' },
} as const;

type Preset = keyof typeof presets;

type ConfigurationForm = {
  id?: number;
  preset: Preset;
  provider: string;
  model: string;
  endpointUrl: string;
  apiKey: string;
  priority: number;
  active: boolean;
};

type TestStatus =
  { kind: 'success'; message: string } | { kind: 'error'; message: string };

const blankForm = (priority: number): ConfigurationForm => ({
  preset: 'Custom',
  provider: 'Custom',
  model: '',
  endpointUrl: '',
  apiKey: '',
  priority,
  active: true,
});

const inputClassName =
  'mt-1 min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)]';

function getPreset(configuration: AiConfigurationDto): Preset {
  return (
    (Object.entries(presets).find(
      ([, preset]) =>
        preset.provider === configuration.provider &&
        preset.endpointUrl === configuration.endpointUrl,
    )?.[0] as Preset | undefined) ?? 'Custom'
  );
}

export function AiConfigurationPanel({
  initialConfigurations,
}: {
  initialConfigurations: AiConfigurationDto[];
}) {
  const [configurations, setConfigurations] = useState(initialConfigurations);
  const [form, setForm] = useState<ConfigurationForm>(() =>
    blankForm(
      Math.max(0, ...initialConfigurations.map(({ priority }) => priority)) + 1,
    ),
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [message, setMessage] = useState('');
  const [testStatuses, setTestStatuses] = useState<Record<number, TestStatus>>(
    {},
  );
  const [draftTestStatus, setDraftTestStatus] = useState<TestStatus | null>(
    null,
  );
  const [parserInput, setParserInput] = useState('');
  const [parserResult, setParserResult] = useState<AiUpdateParserResult | null>(
    null,
  );
  const [parserError, setParserError] = useState('');
  const [isPending, startTransition] = useTransition();

  function startNewConfiguration() {
    setForm(
      blankForm(
        Math.max(0, ...configurations.map(({ priority }) => priority)) + 1,
      ),
    );
    setShowApiKey(false);
    setDraftTestStatus(null);
    setMessage('');
  }

  function editConfiguration(configuration: AiConfigurationDto) {
    setForm({
      id: configuration.id,
      preset: getPreset(configuration),
      provider: configuration.provider,
      model: configuration.model,
      endpointUrl: configuration.endpointUrl,
      apiKey: '',
      priority: configuration.priority,
      active: configuration.active,
    });
    setShowApiKey(false);
    setDraftTestStatus(null);
    setMessage('');
  }

  function saveConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    startTransition(async () => {
      const result = await upsertAiConfiguration({
        ...(form.id ? { id: form.id } : {}),
        provider: form.provider,
        model: form.model,
        endpointUrl: form.endpointUrl,
        ...(form.apiKey ? { apiKey: form.apiKey } : {}),
        ...(form.id ? { priority: form.priority } : {}),
        active: form.active,
      });

      if (!result.success) {
        setMessage(result.error.error);
        return;
      }

      setConfigurations((current) =>
        [
          ...current.filter(({ id }) => id !== result.data.id),
          result.data,
        ].sort(
          (left, right) => left.priority - right.priority || left.id - right.id,
        ),
      );
      startNewConfiguration();
      setMessage('Configuration saved.');
    });
  }

  function toggleActive(configuration: AiConfigurationDto) {
    setMessage('');
    startTransition(async () => {
      const result = await upsertAiConfiguration({
        id: configuration.id,
        provider: configuration.provider,
        model: configuration.model,
        endpointUrl: configuration.endpointUrl,
        priority: configuration.priority,
        active: !configuration.active,
      });
      if (!result.success) {
        setMessage(result.error.error);
        return;
      }

      setConfigurations((current) =>
        current.map((item) =>
          item.id === configuration.id ? result.data : item,
        ),
      );
    });
  }

  function removeConfiguration(id: number) {
    if (!window.confirm('Delete this AI configuration?')) return;
    setMessage('');
    startTransition(async () => {
      const result = await deleteAiConfiguration(id);
      if (!result.success) {
        setMessage(result.error.error);
        return;
      }

      setConfigurations((current) => current.filter((item) => item.id !== id));
      if (form.id === id) startNewConfiguration();
      setMessage('Configuration deleted.');
    });
  }

  function moveConfiguration(id: number, direction: 'up' | 'down') {
    setMessage('');
    startTransition(async () => {
      const result = await swapAiConfigurationPriority(id, direction);
      if (!result.success) {
        setMessage(result.error.error);
        return;
      }

      setConfigurations(result.data);
    });
  }

  function testDraft() {
    setDraftTestStatus(null);
    startTransition(async () => {
      if (!form.apiKey && !form.id) {
        setDraftTestStatus({
          kind: 'error',
          message: 'Enter an API key before testing this configuration.',
        });
        return;
      }

      let input:
        { endpointUrl: string; model: string; apiKey: string } | { id: number };
      if (form.apiKey) {
        input = {
          endpointUrl: form.endpointUrl,
          model: form.model,
          apiKey: form.apiKey,
        };
      } else if (form.id) {
        input = {
          id: form.id,
          endpointUrl: form.endpointUrl,
          model: form.model,
        };
      } else {
        setDraftTestStatus({
          kind: 'error',
          message: 'Enter an API key before testing this configuration.',
        });
        return;
      }

      const result = await testAiConfiguration(input);

      setDraftTestStatus(
        result.success
          ? {
              kind: 'success',
              message: `Connected in ${result.data.latencyMs} ms.`,
            }
          : { kind: 'error', message: result.error.error },
      );
    });
  }

  function testSavedConfiguration(id: number) {
    setTestStatuses((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    startTransition(async () => {
      const result = await testAiConfiguration({ id });
      setTestStatuses((current) => ({
        ...current,
        [id]: result.success
          ? {
              kind: 'success',
              message: `Connected in ${result.data.latencyMs} ms.`,
            }
          : { kind: 'error', message: result.error.error },
      }));
    });
  }

  function testParser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setParserError('');
    setParserResult(null);
    startTransition(async () => {
      const result = await testUpdateParserAction(parserInput);
      if (!result.success) {
        setParserError(result.error.error);
        return;
      }

      setParserResult(result.data);
    });
  }

  return (
    <div className="grid gap-5">
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="text-lg font-bold">
          {form.id ? 'Edit configuration' : 'Add configuration'}
        </h2>
        <form onSubmit={saveConfiguration} className="mt-4 grid gap-4">
          <label className="text-sm font-semibold">
            Provider preset
            <select
              className={inputClassName}
              value={form.preset}
              disabled={isPending}
              onChange={(event) => {
                const preset = event.target.value as Preset;
                setForm((current) => ({
                  ...current,
                  preset,
                  provider: presets[preset].provider,
                  endpointUrl: presets[preset].endpointUrl,
                }));
              }}
            >
              {Object.keys(presets).map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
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
                disabled={isPending}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    provider: event.target.value,
                  }))
                }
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
                disabled={isPending}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    model: event.target.value,
                  }))
                }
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
              disabled={isPending}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  endpointUrl: event.target.value,
                  preset: 'Custom',
                }))
              }
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
            <label className="text-sm font-semibold">
              API key {form.id ? '(leave blank to keep current key)' : ''}
              <span className="mt-1 flex">
                <input
                  className="min-h-11 min-w-0 flex-1 rounded-l-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)]"
                  autoComplete="new-password"
                  required={!form.id}
                  type={showApiKey ? 'text' : 'password'}
                  value={form.apiKey}
                  disabled={isPending}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      apiKey: event.target.value,
                    }))
                  }
                />
                <button
                  type="button"
                  className="min-h-11 rounded-r-lg border border-l-0 border-[var(--border)] px-3 text-xs font-semibold"
                  aria-pressed={showApiKey}
                  onClick={() => setShowApiKey((visible) => !visible)}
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
                disabled={isPending || !form.id}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    priority: Number(event.target.value),
                  }))
                }
              />
            </label>
          </div>

          <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={form.active}
              disabled={isPending}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  active: event.target.checked,
                }))
              }
            />
            Active
          </label>

          <div className="flex flex-wrap gap-3">
            <button
              className="min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-white disabled:opacity-60"
              disabled={isPending}
              type="submit"
            >
              {isPending ? 'Saving…' : 'Save configuration'}
            </button>
            {form.id || form.apiKey ? (
              <button
                className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold disabled:opacity-60"
                disabled={isPending}
                onClick={testDraft}
                type="button"
              >
                Test connection
              </button>
            ) : null}
            {form.id ? (
              <button
                className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold"
                disabled={isPending}
                onClick={startNewConfiguration}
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

      <section className="grid gap-3">
        <h2 className="text-lg font-bold">Saved configurations</h2>
        {configurations.length === 0 ? (
          <p className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)]">
            No AI configurations yet.
          </p>
        ) : (
          configurations.map((configuration, index) => (
            <article
              key={configuration.id}
              className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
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
                {testStatuses[configuration.id] ? (
                  <p
                    role="status"
                    className={`mt-2 text-sm ${
                      testStatuses[configuration.id].kind === 'success'
                        ? 'text-[var(--success)]'
                        : 'text-[var(--critical)]'
                    }`}
                  >
                    {testStatuses[configuration.id].message}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-label={`Move ${configuration.provider} up`}
                  className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50"
                  disabled={isPending || index === 0}
                  onClick={() => moveConfiguration(configuration.id, 'up')}
                >
                  Up
                </button>
                <button
                  type="button"
                  aria-label={`Move ${configuration.provider} down`}
                  className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50"
                  disabled={isPending || index === configurations.length - 1}
                  onClick={() => moveConfiguration(configuration.id, 'down')}
                >
                  Down
                </button>
                <button
                  type="button"
                  aria-pressed={configuration.active}
                  className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm"
                  disabled={isPending}
                  onClick={() => toggleActive(configuration)}
                >
                  {configuration.active ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm"
                  disabled={isPending}
                  onClick={() => editConfiguration(configuration)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm"
                  disabled={isPending}
                  onClick={() => testSavedConfiguration(configuration.id)}
                >
                  Test
                </button>
                <button
                  type="button"
                  className="min-h-10 rounded-lg border border-[var(--critical)]/50 px-3 text-sm text-[var(--critical)]"
                  disabled={isPending}
                  onClick={() => removeConfiguration(configuration.id)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      <details className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <summary className="cursor-pointer text-lg font-bold">
          Test Message Parser
        </summary>
        <p className="mt-3 text-sm text-[var(--muted)]">
          The message text will be sent to active AI providers for testing.
          Avoid submitting sensitive messages unless approved.
        </p>
        <form onSubmit={testParser} className="mt-4 grid gap-3">
          <label className="text-sm font-semibold">
            Station update message
            <textarea
              className={`${inputClassName} min-h-36 resize-y`}
              maxLength={12_000}
              required
              value={parserInput}
              disabled={isPending}
              onChange={(event) => setParserInput(event.target.value)}
              placeholder="Paste a station update message to test..."
            />
          </label>
          <button
            className="min-h-11 w-fit rounded-xl border border-[var(--border)] px-4 text-sm font-semibold disabled:opacity-60"
            disabled={isPending || parserInput.trim().length === 0}
            type="submit"
          >
            {isPending ? 'Testing…' : 'Test parser'}
          </button>
        </form>

        {parserError ? (
          <p role="alert" className="mt-4 text-sm text-[var(--critical)]">
            {parserError}
          </p>
        ) : null}
        {parserResult ? (
          <div className="mt-5 grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[var(--border)] px-3 py-1 text-sm font-semibold">
                {parserResult.provenance.stage === 'ai_verified'
                  ? `AI Verified: ${parserResult.provenance.provider}/${parserResult.provenance.model}`
                  : `Regex Fallback: ${parserResult.provenance.fallbackReason}`}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-sm font-semibold ${
                  parserResult.result.status === 'ok'
                    ? 'bg-[var(--success)]/10 text-[var(--success)]'
                    : 'bg-[var(--critical)]/10 text-[var(--critical)]'
                }`}
              >
                {parserResult.result.status}
              </span>
            </div>
            {parserResult.result.warnings.length > 0 ? (
              <ul className="list-inside list-disc text-sm text-[var(--muted)]">
                {parserResult.result.warnings.map((warning, index) => (
                  <li key={`${warning}-${index}`}>{warning}</li>
                ))}
              </ul>
            ) : null}
            <pre className="max-h-96 overflow-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 text-xs">
              {JSON.stringify(parserResult.result.data, null, 2)}
            </pre>
          </div>
        ) : null}
      </details>

      {message ? (
        <p aria-live="polite" className="text-sm text-[var(--muted)]">
          {message}
        </p>
      ) : null}
    </div>
  );
}
