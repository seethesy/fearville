'use client';
// A role or curse tile for the Storyteller's pickers: its icon, its name and
// its overall strength in its team colour (a Traveler's lean instead).
// Selected, it fills with its colour; there is no check mark.
// Its card (./role-card.tsx) opens while a mouse is over the tile, on
// keyboard focus, and when a finger holds the tile, which never changes the
// selection. Storyteller-only.
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { curseRating, hasStrength, roleRating } from '@/lib/game/hof/strength';
import { curseDef, role } from '@/lib/game/types';
import { toneOf } from './bubble-picker-model';
import { CurseMark, curseLabel } from './curse-mark';
import { FitName } from './fit-name';
import { RoleCard } from './role-card';
import { CurseIcon, RoleIcon } from './role-icon';
import { StrengthPips } from './strength-pips';
import { useLiveText } from './text-context';

/** How long a finger rests on a tile before its card opens, in ms. */
const HOLD = 350;
/** The gap between a tile and its card. */
const GAP = 6;

export type RoleButtonProps = {
  /** A role id, or a curse id with `curse`. */
  id: string;
  curse?: boolean;
  /** The table's script: strength shows only where it has ratings. */
  script?: string;
  /** Chosen: filled with its colour, and `aria-pressed` (or `aria-checked`). */
  selected: boolean;
  /** How often it is chosen: more than once shows as "×2" beside the name. */
  times?: number;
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
  times = 1,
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
  // The card shows while a mouse is over the tile, while it has keyboard
  // focus, or after a hold until a tap or Escape.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || focused || pinned;
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The hold that opened the card ends in a click, which chooses nothing.
  const heldOpen = useRef(false);
  useEffect(() => () => clearTimeout(hold.current), []);
  useEffect(() => {
    if (!pinned) return;
    const away = (event: globalThis.PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setPinned(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [pinned]);
  // The card opens under its tile, or above it where the page's foot would
  // cover it, and never past the right edge of its grid.
  useLayoutEffect(() => {
    const tile = wrap.current?.getBoundingClientRect();
    const card = document.getElementById(cardId);
    if (!open || !tile || !card) return;
    const foot =
      document.querySelector('.setup-foot')?.getBoundingClientRect().top ??
      window.innerHeight;
    const { height, right } = card.getBoundingClientRect();
    const edge = wrap.current?.parentElement?.getBoundingClientRect().right;
    const above =
      tile.bottom + GAP + height > foot && tile.top - GAP - height > 0;
    card.style.translate = `${Math.min(0, (edge ?? right) - right)}px ${above ? -(height + tile.height + 2 * GAP) : 0}px`;
  }, [open, cardId]);

  const r = curse ? undefined : role(id);
  const k = curse ? curseDef(id) : undefined;
  if (!r && !k) return null;
  const name = r ? live(`role.${id}.name`, r.name) : k!.name;
  const team = curse ? 'curse' : toneOf(r!.team);
  const rated = hasStrength(script);
  const rating = !rated
    ? undefined
    : curse
      ? curseRating(id, script)
      : roleRating(id);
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
  const press = (event: PointerEvent) => {
    clearTimeout(hold.current);
    heldOpen.current = false;
    if (event.pointerType === 'mouse') return;
    hold.current = setTimeout(() => {
      heldOpen.current = true;
      setPinned(true);
    }, HOLD);
  };
  const letGo = () => clearTimeout(hold.current);
  const state =
    kind === 'toggle'
      ? { 'aria-pressed': selected }
      : { role: kind, 'aria-checked': selected };
  return (
    <div
      ref={wrap}
      className="role-button-wrap"
      data-team={team}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
    >
      <button
        type="button"
        className="role-button fit-box notched"
        data-team={team}
        data-blocked={blocked || undefined}
        aria-label={
          (k ? curseLabel(k) : name) +
          (times > 1 ? `, chosen ${times} times` : '')
        }
        aria-describedby={
          [meta && metaId, open && cardId].filter(Boolean).join(' ') ||
          undefined
        }
        aria-disabled={blocked || undefined}
        disabled={disabled}
        onFocus={onFocus}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
        onPointerDown={press}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onPointerLeave={letGo}
        onContextMenu={(event) => {
          // A long press would open the browser's own menu over the card.
          if (heldOpen.current) event.preventDefault();
        }}
        onClick={() => {
          if (heldOpen.current) {
            heldOpen.current = false;
            return;
          }
          // Where nothing can be chosen, a tap says why.
          setPinned(blocked);
          if (!blocked) onSelect();
        }}
        {...state}
      >
        {r ? (
          <RoleIcon role={id} tone="team" />
        ) : (
          <CurseIcon curse={id} tone="team" />
        )}
        <FitName name={name} className="role-button-name" hidden />
        {times > 1 && (
          <span className="role-button-times figure" aria-hidden="true">
            ×{times}
          </span>
        )}
        {/* The button's own name says it to a screen reader; the space keeps
            the two words apart in what is shown. */}
        {k && ' '}
        {k && <CurseMark curse={k} />}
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
      {/* For a screen reader on a phone, which cannot hold a tile. */}
      <button
        type="button"
        tabIndex={-1}
        className="sr-only"
        aria-label={`About ${name}${curse ? ' (curse)' : ''}`}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onKeyDown={onKeyDown}
        onClick={() => setPinned((v) => !v)}
      />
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
