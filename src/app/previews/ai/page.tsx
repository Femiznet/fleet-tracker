'use client';

import { NewAiPage, type NewAiPageProps } from '@fleet/ai/components';

const noop = () => undefined;

const previewProps: NewAiPageProps = {
  eyebrow: 'Operations settings',
  title: 'AI setup',
  description:
    'Manage provider credentials and connection settings. API keys are encrypted before they are stored.',
  configurations: [
    {
      configuration: {
        id: 1,
        provider: 'OpenRouter',
        model: 'openai/gpt-4o-mini',
        endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
        priority: 1,
        active: true,
        hasKey: true,
        keyHint: '••••demo',
      },
      testStatus: { kind: 'success', message: 'Connected in 380 ms.' },
      moveUpDisabled: true,
      moveDownDisabled: false,
      toggleDisabled: false,
      toggleLabel: 'Disable',
      editDisabled: false,
      testDisabled: false,
      testLabel: 'Test',
      deleteDisabled: false,
    },
    {
      configuration: {
        id: 2,
        provider: 'Groq',
        model: 'llama-3.3-70b-versatile',
        endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
        priority: 2,
        active: false,
        hasKey: true,
        keyHint: '••••view',
      },
      testStatus: { kind: 'error', message: 'Connection test failed.' },
      moveUpDisabled: false,
      moveDownDisabled: true,
      toggleDisabled: false,
      toggleLabel: 'Enable',
      editDisabled: false,
      testDisabled: false,
      testLabel: 'Test',
      deleteDisabled: false,
    },
  ],
  form: {
    preset: 'Custom',
    provider: 'Custom',
    model: '',
    endpointUrl: '',
    apiKey: '',
    priority: 3,
    active: true,
  },
  formTitle: 'Add configuration',
  presetOptions: [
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
  ],
  apiKeyLabel: 'API key',
  apiKeyRequired: true,
  showApiKey: false,
  priorityDisabled: true,
  saveDisabled: false,
  saveLabel: 'Save configuration',
  showDraftTestButton: false,
  draftTestDisabled: true,
  draftTestLabel: 'Test connection',
  showCancelEditButton: false,
  cancelEditDisabled: true,
  draftTestStatus: null,
  message: '',
  onSave: (event) => event.preventDefault(),
  onPresetChange: noop,
  onProviderChange: noop,
  onModelChange: noop,
  onEndpointUrlChange: noop,
  onApiKeyChange: noop,
  onPriorityChange: noop,
  onActiveChange: noop,
  onToggleApiKeyVisibility: noop,
  onTestDraft: noop,
  onCancelEdit: noop,
  onMoveConfiguration: noop,
  onToggleConfiguration: noop,
  onEditConfiguration: noop,
  onTestConfiguration: noop,
  onDeleteConfiguration: noop,
};

export default function AiPreviewPage() {
  return <NewAiPage {...previewProps} />;
}
