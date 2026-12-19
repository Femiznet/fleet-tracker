'use client';

import { AiConfigurationForm } from './AiConfigurationForm';
import { AiPageHeader } from './AiPageHeader';
import { SavedConfigurationsList } from './SavedConfigurationsList';
import type { NewAiPageProps } from './types';

export function NewAiPage(props: NewAiPageProps) {
  return (
    <main className="px-3 py-3 sm:px-8 sm:py-6">
      <div className="mx-auto max-w-5xl">
        <AiPageHeader {...props} />
        <div className="grid gap-5">
          <AiConfigurationForm {...props} />
          <SavedConfigurationsList {...props} />
          {props.message ? (
            <p aria-live="polite" className="text-sm text-[var(--muted)]">
              {props.message}
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
