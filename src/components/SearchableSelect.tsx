'use client';

import { useState } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { Check, ChevronDown } from 'lucide-react';
import { ClearFieldButton } from '@/components/ClearFieldButton';

export interface SearchableSelectOption {
  value: string;
  label: string;
}

export function SearchableSelect({
  id,
  label,
  options,
  value,
  onChange,
  placeholder,
  disabled = false,
  clearable = true,
  className = 'mt-1 w-full',
  emptyMessage,
  openOnType = false,
}: {
  id: string;
  label: string;
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  emptyMessage?: string;
  openOnType?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const selectedOption = options.find((option) => option.value === value);

  return (
    <Autocomplete.Root
      items={options}
      open={openOnType ? query.trim().length > 0 : undefined}
      value={isSearching ? query : (selectedOption?.label ?? '')}
      onValueChange={(nextValue, eventDetails) => {
        if (eventDetails.reason === 'item-press') {
          const selected = options.find((option) => option.label === nextValue);
          if (selected) onChange(selected.value);
          setQuery('');
          setIsSearching(false);
          return;
        }

        setQuery(nextValue);
        setIsSearching(true);
        if (clearable && value) onChange('');
      }}
      itemToStringValue={(option) => option.label}
      disabled={disabled}
    >
      <div className="relative">
        <Autocomplete.Trigger
          className={`flex min-h-11 w-full cursor-text items-center rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 pr-10 text-sm text-[var(--fg)] outline-none transition-colors hover:border-[var(--brand)]/60 focus-within:ring-2 focus-within:ring-[var(--ring)] disabled:pointer-events-none disabled:opacity-50 ${className}`}
        >
          <Autocomplete.InputGroup className="w-full">
            <Autocomplete.Input
              id={id}
              aria-label={label}
              className="w-full bg-transparent outline-none placeholder:text-[var(--muted)]"
              placeholder={placeholder}
              onFocus={() => {
                setQuery('');
                setIsSearching(true);
              }}
              onBlur={() => {
                setQuery('');
                setIsSearching(false);
              }}
            />
          </Autocomplete.InputGroup>
        </Autocomplete.Trigger>
        {clearable && (query || value) ? (
          <ClearFieldButton
            label={`Clear ${label.toLowerCase()}`}
            stopPropagation
            disabled={disabled}
            className="right-1 top-1/2 -translate-y-1/2"
            onClick={() => {
              setQuery('');
              setIsSearching(false);
              onChange('');
            }}
          />
        ) : (
          <ChevronDown
            aria-hidden="true"
            size={16}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          />
        )}
      </div>
      <Autocomplete.Portal>
        <Autocomplete.Positioner side="bottom" sideOffset={4}>
          <Autocomplete.Popup className="motion-safe:animate-[dropdown-enter_160ms_ease-out] z-50 max-h-56 w-[var(--anchor-width)] origin-top overflow-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--fg)] shadow-xl">
            <Autocomplete.List>
              {(option: SearchableSelectOption) => (
                <Autocomplete.Item
                  key={option.value}
                  value={option}
                  className="relative flex min-h-10 cursor-pointer select-none items-center rounded-md py-2 pl-8 pr-3 text-sm outline-none hover:bg-[var(--bg)] focus:bg-[var(--bg)] data-[active]:bg-[var(--bg)] data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                >
                  <span className="absolute left-3 flex h-3.5 w-3.5 items-center justify-center">
                    {option.value === value ? (
                      <Check aria-hidden="true" size={13} />
                    ) : null}
                  </span>
                  {option.label}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
            {query.trim() ? (
              <Autocomplete.Empty className="px-3 py-2 text-sm text-[var(--muted)]">
                {emptyMessage ?? `No ${label.toLowerCase()} found.`}
              </Autocomplete.Empty>
            ) : null}
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
