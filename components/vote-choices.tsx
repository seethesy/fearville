'use client';
import { Check, X, Minus } from 'lucide-react';
export function VoteChoices({
  value,
  onChange,
  disabled = false,
  label = 'Vote',
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
  /** One row of three 44px letters (Y, N, A), each named in full. */
  compact?: boolean;
}) {
  return (
    <fieldset
      className={'vote-choices' + (compact ? ' is-compact' : '')}
      aria-label={label}
    >
      {[
        { value: 'true', label: 'Yes', Icon: Check },
        { value: 'false', label: 'No', Icon: X },
        { value: 'null', label: 'Abstain', Icon: Minus },
      ].map(({ value: choice, label: text, Icon }) => (
        <button
          type="button"
          key={choice}
          className={`vote-choice vote-${choice}`}
          aria-pressed={value === choice}
          aria-label={compact ? text : undefined}
          disabled={disabled}
          onClick={() => onChange(choice)}
        >
          {compact ? (
            <span aria-hidden="true">{text.charAt(0)}</span>
          ) : (
            <>
              <Icon aria-hidden="true" />
              {text}
            </>
          )}
        </button>
      ))}
    </fieldset>
  );
}
