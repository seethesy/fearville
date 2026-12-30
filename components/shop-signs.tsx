'use client';
/* Signs are button-based radios with arrow-key focus. */
/* eslint-disable jsx-a11y/prefer-tag-over-role */
// One wooden shop sign per script, hanging on chains from a beam: how a script
// is chosen on the Rules page and when hosting a table. A radiogroup: arrow
// keys move, Enter or Space chooses, and the chosen sign is lit.
import { useRef, type KeyboardEvent } from 'react';
import { useReducedMotion } from '@/hooks/use-motion';
import { COMING_SOON } from '@/lib/game/coming-soon';
import { SCRIPTS, plusScript } from '@/lib/game/types';
import { nextIndex } from './bubble-picker-model';

export type ShopSign = {
  /** A script's id, `horrors` or `holyMoonStars`. */
  id: string;
  name: string;
  art: 'mask' | 'moon' | 'anchor';
  /** A script nobody can play yet: only the Rules page has its sign. */
  soon?: true;
};
const SIGNS: ShopSign[] = [
  { id: 'horrors', name: SCRIPTS.horrors, art: 'mask' },
  { id: 'holyMoonStars', name: SCRIPTS.holyMoonStars, art: 'moon' },
];

/** The signs of the scripts the app offers: one for each script with its
 * Standard or its Plus version on. */
export const scriptSigns = (enabled: (script: string) => boolean) =>
  SIGNS.filter(({ id }) => enabled(id) || enabled(plusScript(id)));

export function ShopSigns({
  signs,
  value,
  onChange,
  label,
  disabled = false,
}: {
  signs: ShopSign[];
  value: string;
  onChange: (id: string) => void;
  /** The group's name for screen readers, such as "Script". */
  label: string;
  disabled?: boolean;
}) {
  const still = useReducedMotion();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = signs.findIndex(({ id }) => id === value);
  const onKeyDown = (event: KeyboardEvent) => {
    const current = buttons.current.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const next = nextIndex(signs.length, current, event.key);
    if (next === null) return;
    event.preventDefault();
    buttons.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      className="shop-signs"
      data-still={still || undefined}
      data-many={signs.length > 2 || undefined}
      onKeyDown={onKeyDown}
    >
      {signs.map(({ id, name, art, soon }, i) => (
        <button
          key={id}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-label={soon ? `${name}, ${COMING_SOON.toLowerCase()}` : name}
          aria-checked={id === value}
          tabIndex={i === Math.max(chosen, 0) ? 0 : -1}
          className="shop-sign"
          data-art={art}
          disabled={disabled}
          onClick={() => {
            if (id !== value) onChange(id);
          }}
        >
          <span className="shop-sign-swing">
            <span className="shop-sign-art" aria-hidden="true" />
            <span className="shop-sign-board">
              <span>{name}</span>
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
