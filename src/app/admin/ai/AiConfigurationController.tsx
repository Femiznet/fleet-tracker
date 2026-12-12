'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { NewAiPage } from '@fleet/ai/components';
import type {
  AiConfigurationFormState,
  AiConfigurationStatus,
  AiProviderPresetOption,
  ConfigurationRowView,
} from '@fleet/ai/components';
import {
  deleteAiConfiguration,
  swapAiConfigurationPriority,
  testAiConfiguration,
  upsertAiConfiguration,
} from '@/actions/admin/ai/actions';
import type { AiConfigurationDto } from '@fleet/ai';

const presetOptions: AiProviderPresetOption[] = [
  {
    id: 'Google Gemini',
    provider: 'Google Gemini',
    endpointUrl:
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  },
  {
    id: 'Groq',
    provider: 'Groq',
    endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
  },
  {
    id: 'OpenRouter',
    provider: 'OpenRouter',
    endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
  },
  { id: 'Custom', provider: 'Custom', endpointUrl: '' },
];

function blankForm(priority: number): AiConfigurationFormState {
  return {
    preset: 'Custom',
    provider: 'Custom',
    model: '',
    endpointUrl: '',
    apiKey: '',
    priority,
    active: true,
  };
}

function getPreset(configuration: AiConfigurationDto) {
  return (
    presetOptions.find(
      (preset) =>
        preset.provider === configuration.provider &&
        preset.endpointUrl === configuration.endpointUrl,
    )?.id ?? 'Custom'
  );
}

export function AiConfigurationController({
  initialConfigurations,
}: {
  initialConfigurations: AiConfigurationDto[];
}) {
  const [configurations, setConfigurations] = useState(initialConfigurations);
  const [form, setForm] = useState<AiConfigurationFormState>(() =>
    blankForm(
      Math.max(0, ...initialConfigurations.map(({ priority }) => priority)) + 1,
    ),
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [message, setMessage] = useState('');
  const [testStatuses, setTestStatuses] = useState<
    Record<number, AiConfigurationStatus>
  >({});
  const [draftTestStatus, setDraftTestStatus] =
    useState<AiConfigurationStatus | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const isActionPending = (key: string) => isPending && activeAction === key;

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
    setActiveAction('save');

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
        setActiveAction(null);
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
      setActiveAction(null);
      setMessage('Configuration saved.');
    });
  }

  function toggleConfiguration(configuration: AiConfigurationDto) {
    setMessage('');
    setActiveAction(`toggle-${configuration.id}`);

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
        setActiveAction(null);
        setMessage(result.error.error);
        return;
      }

      setConfigurations((current) =>
        current.map((item) =>
          item.id === configuration.id ? result.data : item,
        ),
      );
      setActiveAction(null);
    });
  }

  function removeConfiguration(id: number) {
    if (!window.confirm('Delete this AI configuration?')) return;
    setMessage('');
    setActiveAction(`delete-${id}`);

    startTransition(async () => {
      const result = await deleteAiConfiguration(id);
      if (!result.success) {
        setActiveAction(null);
        setMessage(result.error.error);
        return;
      }

      setConfigurations((current) => current.filter((item) => item.id !== id));
      if (form.id === id) startNewConfiguration();
      setActiveAction(null);
      setMessage('Configuration deleted.');
    });
  }

  function moveConfiguration(id: number, direction: 'up' | 'down') {
    setMessage('');
    setActiveAction(`move-${id}-${direction}`);

    startTransition(async () => {
      const result = await swapAiConfigurationPriority(id, direction);
      if (!result.success) {
        setActiveAction(null);
        setMessage(result.error.error);
        return;
      }

      setConfigurations(result.data);
      setActiveAction(null);
    });
  }

  function testDraft() {
    setDraftTestStatus(null);
    setActiveAction('test-draft');

    startTransition(async () => {
      if (!form.apiKey && !form.id) {
        setActiveAction(null);
        setDraftTestStatus({
          kind: 'error',
          message: 'Enter an API key before testing this configuration.',
        });
        return;
      }

      let input:
        | { endpointUrl: string; model: string; apiKey: string }
        | { id: number; endpointUrl: string; model: string };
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
        setActiveAction(null);
        setDraftTestStatus({
          kind: 'error',
          message: 'Enter an API key before testing this configuration.',
        });
        return;
      }

      const result = await testAiConfiguration(input);
      setActiveAction(null);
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
    setActiveAction(`test-saved-${id}`);
    setTestStatuses((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });

    startTransition(async () => {
      const result = await testAiConfiguration({ id });
      setActiveAction(null);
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

  const rows: ConfigurationRowView[] = configurations.map(
    (configuration, index) => {
      const togglePending = isActionPending(`toggle-${configuration.id}`);
      const testPending = isActionPending(`test-saved-${configuration.id}`);
      const deletePending = isActionPending(`delete-${configuration.id}`);

      return {
        configuration,
        testStatus: testStatuses[configuration.id] ?? null,
        moveUpDisabled:
          isActionPending(`move-${configuration.id}-up`) || index === 0,
        moveDownDisabled:
          isActionPending(`move-${configuration.id}-down`) ||
          index === configurations.length - 1,
        toggleDisabled: togglePending,
        toggleLabel: togglePending
          ? 'Updating…'
          : configuration.active
            ? 'Disable'
            : 'Enable',
        editDisabled: togglePending || testPending || deletePending,
        testDisabled: testPending,
        testLabel: testPending ? 'Testing…' : 'Test',
        deleteDisabled: deletePending,
      };
    },
  );

  const saveDisabled = isActionPending('save');

  return (
    <NewAiPage
      eyebrow="Operations settings"
      title="AI setup"
      description="Manage provider credentials and connection settings. API keys are encrypted before they are stored."
      configurations={rows}
      form={form}
      formTitle={form.id ? 'Edit configuration' : 'Add configuration'}
      presetOptions={presetOptions}
      apiKeyLabel={
        form.id ? 'API key (leave blank to keep current key)' : 'API key'
      }
      apiKeyRequired={!form.id}
      showApiKey={showApiKey}
      priorityDisabled={saveDisabled || !form.id}
      saveDisabled={saveDisabled}
      saveLabel={saveDisabled ? 'Saving…' : 'Save configuration'}
      showDraftTestButton={Boolean(form.id || form.apiKey)}
      draftTestDisabled={isActionPending('test-draft')}
      draftTestLabel={
        isActionPending('test-draft') ? 'Testing…' : 'Test connection'
      }
      showCancelEditButton={Boolean(form.id)}
      cancelEditDisabled={saveDisabled}
      draftTestStatus={draftTestStatus}
      message={message}
      onSave={saveConfiguration}
      onPresetChange={(presetId) => {
        const preset = presetOptions.find(({ id }) => id === presetId);
        if (!preset) {
          setMessage('Select a valid provider preset.');
          return;
        }
        setForm((current) => ({
          ...current,
          preset: preset.id,
          provider: preset.provider,
          endpointUrl: preset.endpointUrl,
        }));
      }}
      onProviderChange={(provider) =>
        setForm((current) => ({ ...current, provider }))
      }
      onModelChange={(model) => setForm((current) => ({ ...current, model }))}
      onEndpointUrlChange={(endpointUrl) =>
        setForm((current) => ({ ...current, endpointUrl, preset: 'Custom' }))
      }
      onApiKeyChange={(apiKey) =>
        setForm((current) => ({ ...current, apiKey }))
      }
      onPriorityChange={(priority) =>
        setForm((current) => ({ ...current, priority: Number(priority) }))
      }
      onActiveChange={(active) =>
        setForm((current) => ({ ...current, active }))
      }
      onToggleApiKeyVisibility={() => setShowApiKey((visible) => !visible)}
      onTestDraft={testDraft}
      onCancelEdit={startNewConfiguration}
      onMoveConfiguration={moveConfiguration}
      onToggleConfiguration={(id) => {
        const configuration = configurations.find((item) => item.id === id);
        if (configuration) toggleConfiguration(configuration);
      }}
      onEditConfiguration={editConfiguration}
      onTestConfiguration={testSavedConfiguration}
      onDeleteConfiguration={removeConfiguration}
    />
  );
}
