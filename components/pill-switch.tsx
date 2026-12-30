'use client';
import type { LucideIcon } from 'lucide-react';

/**
 * Two choices in one pill: the lit half is the one that holds. A named group
 * of buttons, so a screen reader hears both and which one is on.
 */
export function PillSwitch<T extends string>({
  label,
  options,
  value,
  disabled = false,
  onChange,
}: {
  /** The group's name for screen readers, such as "Players". */
  label: string;
  options: readonly { id: T; label: string; Icon: LucideIcon }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="pill-switch" aria-label={label}>
      {options.map(({ id, label: name, Icon }) => (
        <button
          type="button"
          key={id}
          aria-pressed={id === value}
          disabled={disabled}
          onClick={() => {
            if (id !== value) onChange(id);
          }}
        >
          <Icon size={18} aria-hidden="true" />
          {name}
        </button>
      ))}
    </fieldset>
  );
}
