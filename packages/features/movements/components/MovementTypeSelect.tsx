'use client';

export type MovementType = { value: string; label: string };

export interface MovementTypeSelectProps {
  types: readonly MovementType[];
  onTypeChange: (type: string) => void;
  selectedType: string;
}

export function MovementTypeSelect({
  types,
  onTypeChange,
  selectedType,
}: MovementTypeSelectProps) {
  return (
    <div
      aria-label="Choose a movement type"
      className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      role="group"
    >
      {types.map((type) => {
        const selected = type.value === selectedType;

        return (
          <button
            key={type.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onTypeChange(type.value)}
            className={`min-h-11 cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-all duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:scale-[0.98] ${
              selected
                ? 'border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-foreground)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-[var(--brand)]/50 hover:bg-[var(--brand-soft)]'
            }`}
          >
            {type.label}
          </button>
        );
      })}
    </div>
  );
}
