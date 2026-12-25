'use client';
// A role or curse pill for the Storyteller's pickers: its icon, its name and,
// on a second line, its overall strength in its team colour (a Traveler's
// lean instead). Selected, it fills with its colour; there is no check mark.
// Its card (./role-card.tsx) opens on hover and on keyboard focus, and from
// the small info button inside the pill, which never changes the selection
// (the only way on a phone). Storyteller-only.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { Info } from 'lucide-react';
import { curseRating, hasStrength, roleRating } from '@/lib/game/hof/strength';
import { curseDef, role } from '@/lib/game/types';
import { toneOf } from './bubble-picker-model';
import { RoleCard } from './role-card';
import { CurseIcon, RoleIcon } from './role-icon';
import { StrengthPips } from './strength-pips';
import { useLiveText } from './text-context';

export type RoleButtonProps = {
  /** A role id, or a curse id with `curse`. */
  id: string;
  curse?: boolean;
  /** The table's script: strength shows only where it has ratings. */
  script?: string;
  /** Chosen: filled with its colour, and `aria-pressed` (or `aria-checked`). */
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
  /** Can't be chosen here: dashed and greyed, with `reason` on its card. */
  blocked?: boolean;
  /** Shown on the card, under the description. */
  reason?: string;
  /**
   * Inside a radiogroup or a checkbox group, the pill is a radio or a
   * checkbox (`aria-checked`); otherwise a toggle button (`aria-pressed`).
   */
  kind?: 'toggle' | 'radio' | 'checkbox';
};

export function RoleButton({
  id,
  curse = false,
  script,
  selected,
  onSelect,
  disabled = false,
  blocked = false,
  reason,
  kind = 'toggle',
}: RoleButtonProps) {
  const live = useLiveText();
  const cardId = useId();
  const metaId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  // The card shows while the pointer is over the pill, while it has keyboard
  // focus, or after its info button until a tap elsewhere or Escape.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || focused || pinned;
  useEffect(() => {
    if (!pinned) return;
    const away = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setPinned(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [pinned]);

  const r = curse ? undefined : role(id);
  const k = curse ? curseDef(id) : undefined;
  if (!r && !k) return null;
  const name = r ? live(`role.${id}.name`, r.name) : k!.name;
  const team = curse ? 'curse' : toneOf(r!.team);
  const rated = hasStrength(script);
  const rating = !rated ? undefined : curse ? curseRating(id) : roleRating(id);
  const lean = rating && 'lean' in rating ? rating.lean : undefined;
  const meta = lean
    ? lean
    : rating
      ? curse
        ? `Takes ${rating.strength} from Good`
        : `Strength ${rating.strength} of 5`
      : '';
  const onFocus = (event: FocusEvent<HTMLButtonElement>) => {
    // A click focuses the pill too; only keyboard focus opens the card.
    if (event.currentTarget.matches(':focus-visible')) setFocused(true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      // Close the card, not a dialog around the picker.
      event.stopPropagation();
      setHovered(false);
      setFocused(false);
      setPinned(false);
    }
  };
  const state =
    kind === 'toggle'
      ? { 'aria-pressed': selected }
      : { role: kind, 'aria-checked': selected };
  return (
    <div
      ref={wrap}
      className="role-button-wrap"
      data-team={team}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        className="role-button"
        data-team={team}
        data-blocked={blocked || undefined}
        aria-label={name}
        aria-describedby={
          [meta && metaId, open && cardId].filter(Boolean).join(' ') ||
          undefined
        }
        aria-disabled={blocked || undefined}
        disabled={disabled}
        onFocus={onFocus}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
        onClick={() => {
          if (!blocked) onSelect();
        }}
        {...state}
      >
        {r ? (
          <RoleIcon role={id} tone="team" />
        ) : (
          <CurseIcon curse={id} tone="team" />
        )}
        <span className="role-button-name" aria-hidden="true">
          {name}
        </span>
        <span className="role-button-meta" aria-hidden="true">
          {lean ??
            (rating && (
              <StrengthPips
                strength={rating.strength}
                team={rating.team}
                label=""
              />
            ))}
        </span>
        {meta && (
          <span id={metaId} className="sr-only">
            {meta}
          </span>
        )}
      </button>
      <button
        type="button"
        className="role-button-info"
        aria-label={`About ${name}${curse ? ' (curse)' : ''}`}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onKeyDown={onKeyDown}
        onClick={() => setPinned((v) => !v)}
        onBlur={(event: FocusEvent<HTMLButtonElement>) => {
          if (!wrap.current?.contains(event.relatedTarget as Node))
            setPinned(false);
        }}
      >
        <Info aria-hidden="true" />
      </button>
      {open && (
        <RoleCard
          id={id}
          curse={curse}
          script={script}
          cardId={cardId}
          reason={reason}
        />
      )}
    </div>
  );
}
