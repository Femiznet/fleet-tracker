export const skidImportFields = [
  { key: 'skidNum', label: 'Skid number', required: true },
  { key: 'currentLoc', label: 'Current location', required: false },
  { key: 'state', label: 'State', required: false },
  { key: 'isNew', label: 'Is new', required: false },
] as const;

export type SkidImportField = (typeof skidImportFields)[number]['key'];

export const skidExportFields = [
  { key: 'skidNum', label: 'Skid number', required: true },
  { key: 'customerId', label: 'Customer ID', required: false },
  { key: 'currentLoc', label: 'Current location', required: false },
  { key: 'status', label: 'Status', required: false },
  { key: 'state', label: 'State', required: false },
  { key: 'isForWashing', label: 'Is for washing', required: false },
  { key: 'maintenanceNote', label: 'Maintenance note', required: false },
  {
    key: 'plantStatusPriority',
    label: 'Plant status priority',
    required: false,
  },
  { key: 'isNew', label: 'Is new', required: false },
] as const;

export type SkidExportField = (typeof skidExportFields)[number]['key'];
