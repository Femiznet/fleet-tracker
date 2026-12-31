'use client';

import { useState, useTransition } from 'react';
import { updatePlantManualState } from './actions';
import { formatPlantStatusWhatsApp, type PlantStatusPayload } from './format-status';

export function PlantStatusBoard({ initialData }: { initialData: PlantStatusPayload }) {
  const [isPending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);

  // Raw JSON editor for quick testing of manual state
  const [manualJson, setManualJson] = useState(() =>
    JSON.stringify(
      {
        header: initialData.header,
        skid_overrides: { '5308': { note: '200 bar' } },
        extra_sections: initialData.extra_sections,
      },
      null,
      2
    )
  );

  const handleSave = () => {
    try {
      const parsed = JSON.parse(manualJson);
      startTransition(async () => {
        await updatePlantManualState(parsed, parsed.header?.officers_on_duty?.[0]);
      });
    } catch {
      alert('Invalid JSON');
    }
  };

  const handleCopy = async () => {
    const whatsappText = formatPlantStatusWhatsApp(initialData);
    await navigator.clipboard.writeText(whatsappText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6 font-mono text-sm">
      <div className="flex items-center justify-between border-b pb-3">
        <h1 className="text-lg font-bold">Plant Status (Test Harness)</h1>
        <div className="flex gap-2">
          <button
            onClick={handleSave}
            disabled={isPending}
            className="rounded bg-blue-600 px-3 py-1.5 text-white disabled:opacity-50"
          >
            {isPending ? 'Saving...' : 'Save Manual JSON'}
          </button>
          <button
            onClick={handleCopy}
            className="rounded bg-emerald-600 px-3 py-1.5 text-white"
          >
            {copied ? 'Copied!' : 'Copy WhatsApp Text'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <div className="mb-1 font-bold">1. Editable Manual State (JSONB)</div>
          <textarea
            rows={22}
            value={manualJson}
            onChange={(e) => setManualJson(e.target.value)}
            className="w-full rounded border p-2 text-xs"
          />
        </div>

        <div>
          <div className="mb-1 font-bold">2. Live WhatsApp Output Preview</div>
          <pre className="h-[460px] overflow-auto whitespace-pre-wrap rounded border bg-gray-50 p-3 text-xs">
            {formatPlantStatusWhatsApp(initialData)}
          </pre>
        </div>
      </div>
    </div>
  );
}
