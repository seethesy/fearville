'use client';
import { useState } from 'react';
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
  // The side tapped here confirms with its icon (motion.css, Taps).
  const [tapped, setTapped] = useState('');
  return (
    <fieldset
      className={'vote-choices' + (compact ? ' is-compact' : '')}
      aria-label={label}
    >
      {[
        { value: 'true', label: 'Yes', Icon: Check },
        { value: 'false', label: 'No', Icon: X },
        { value: 'null', label: 'Abstain', Icon: Minus },
      ].map(({ value: choice, label: text, Icon }) => {
        const confirm =
          tapped === choice && value === choice ? 'tap-confirm' : undefined;
        return (
          <button
            type="button"
            key={choice}
            className={`vote-choice vote-${choice}`}
            aria-pressed={value === choice}
            aria-label={compact ? text : undefined}
            disabled={disabled}
            onClick={() => {
              setTapped(choice);
              onChange(choice);
            }}
          >
            {compact ? (
              <span aria-hidden="true" className={confirm}>
                {text.charAt(0)}
              </span>
            ) : (
              <>
                <Icon aria-hidden="true" className={confirm} />
                {text}
              </>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}
