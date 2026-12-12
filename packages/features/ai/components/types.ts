import type { FormEvent } from 'react';
import type { AiConfigurationDto } from '../types';

export type AiConfigurationFormState = {
  id?: number;
  preset: string;
  provider: string;
  model: string;
  endpointUrl: string;
  apiKey: string;
  priority: number;
  active: boolean;
};

export type AiConfigurationStatus = {
  kind: 'success' | 'error';
  message: string;
};

export type AiProviderPresetOption = {
  id: string;
  provider: string;
  endpointUrl: string;
};

export type ConfigurationRowView = {
  configuration: AiConfigurationDto;
  testStatus: AiConfigurationStatus | null;
  moveUpDisabled: boolean;
  moveDownDisabled: boolean;
  toggleDisabled: boolean;
  toggleLabel: string;
  editDisabled: boolean;
  testDisabled: boolean;
  testLabel: string;
  deleteDisabled: boolean;
};

export type NewAiPageProps = {
  eyebrow: string;
  title: string;
  description: string;
  configurations: ConfigurationRowView[];
  form: AiConfigurationFormState;
  formTitle: string;
  presetOptions: AiProviderPresetOption[];
  apiKeyLabel: string;
  apiKeyRequired: boolean;
  showApiKey: boolean;
  priorityDisabled: boolean;
  saveDisabled: boolean;
  saveLabel: string;
  showDraftTestButton: boolean;
  draftTestDisabled: boolean;
  draftTestLabel: string;
  showCancelEditButton: boolean;
  cancelEditDisabled: boolean;
  draftTestStatus: AiConfigurationStatus | null;
  message: string;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onPresetChange: (presetId: string) => void;
  onProviderChange: (provider: string) => void;
  onModelChange: (model: string) => void;
  onEndpointUrlChange: (endpointUrl: string) => void;
  onApiKeyChange: (apiKey: string) => void;
  onPriorityChange: (priority: string) => void;
  onActiveChange: (active: boolean) => void;
  onToggleApiKeyVisibility: () => void;
  onTestDraft: () => void;
  onCancelEdit: () => void;
  onMoveConfiguration: (id: number, direction: 'up' | 'down') => void;
  onToggleConfiguration: (id: number) => void;
  onEditConfiguration: (configuration: AiConfigurationDto) => void;
  onTestConfiguration: (id: number) => void;
  onDeleteConfiguration: (id: number) => void;
};

export type AiPageHeaderProps = Pick<
  NewAiPageProps,
  'eyebrow' | 'title' | 'description'
>;

export type AiConfigurationFormProps = Pick<
  NewAiPageProps,
  | 'form'
  | 'formTitle'
  | 'presetOptions'
  | 'apiKeyLabel'
  | 'apiKeyRequired'
  | 'showApiKey'
  | 'priorityDisabled'
  | 'saveDisabled'
  | 'saveLabel'
  | 'showDraftTestButton'
  | 'draftTestDisabled'
  | 'draftTestLabel'
  | 'showCancelEditButton'
  | 'cancelEditDisabled'
  | 'draftTestStatus'
  | 'onSave'
  | 'onPresetChange'
  | 'onProviderChange'
  | 'onModelChange'
  | 'onEndpointUrlChange'
  | 'onApiKeyChange'
  | 'onPriorityChange'
  | 'onActiveChange'
  | 'onToggleApiKeyVisibility'
  | 'onTestDraft'
  | 'onCancelEdit'
>;

export type SavedConfigurationsListProps = Pick<
  NewAiPageProps,
  | 'configurations'
  | 'onMoveConfiguration'
  | 'onToggleConfiguration'
  | 'onEditConfiguration'
  | 'onTestConfiguration'
  | 'onDeleteConfiguration'
>;

export type ConfigurationCardProps = Omit<
  SavedConfigurationsListProps,
  'configurations'
> & {
  row: ConfigurationRowView;
};
