'use client';
/* eslint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/no-static-element-interactions -- Bubbles are buttons with
   role="radio": a native radio selects on every arrow key (which would pick
   and close the popover), and a disabled one can't take focus to read why.
   The group's role ("radiogroup", or "group" for a multi-pick) is chosen at
   run time, which the static-interaction rule can't see. */
// One bubble picker for every select pick. Player picks are inline
// pill bubbles; role picks open a popover with the roles grouped by team.
// Hover, focus or tap a bubble for its card. Logic: ./bubble-picker-model.ts.
//
// Accessibility: each picker is a radiogroup named by its label, each bubble a
// radio named exactly by the player's or role's name, with aria-checked,
// aria-disabled and a description (team and reason). Arrow keys, Home and End
// move focus; Enter or Space selects; Escape closes the popover.
//
// `storyteller` turns on team colours and role cards. Leave it off (neutral
// mode) on player-facing screens: player bubbles never show another player's
// team, and neutral mode never reads a player's role.
//
// The same picker replaces every dropdown outside the admin pages.
// `kind="plain"` lists any value/label options (settings, filters); `values`
// makes a multi-pick, where the group is role="group" and each bubble a
// role="checkbox" (onChange gets the toggled value). `dropdown` opens a plain
// pick from a button, as the role popover does: only the Storyteller's script
// and preset pickers in the Roles step use it.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Check, Ban, CircleHelp } from 'lucide-react';
import { curseDef, role } from '@/lib/game/types';
import { cn } from '@/lib/utils';
import { useLiveText } from './text-context';
import { RoleStrength } from './strength-pips';
import {
  buildBubbles,
  describe,
  nextIndex,
  tabStop,
  teamLabel,
  type Bubble,
  type BubblePlayer,
  type PickKind,
  type PickOption,
} from './bubble-picker-model';

export type BubblePickerProps = {
  /** The field label; also the radiogroup's accessible name. */
  label: string;
  options: readonly PickOption[];
  value: string;
  /** Called with the picked value (in a multi-pick, the toggled value). */
  onChange: (value: string) => void;
  /** Multi-pick: every checked value. Bubbles become checkboxes. */
  values?: readonly string[];
  /** "Override standard rules": unlocks soft-rule options. */
  override?: boolean;
  /** Seats at the table, to name player bubbles (none for a plain list). */
  players?: readonly BubblePlayer[];
  script?: string;
  /** Team colours, roles in player cards and strength pips. */
  storyteller?: boolean;
  /** Force player, role or plain instead of reading the option values. */
  kind?: PickKind;
  /** Accessible name of the popover button (default: the label). */
  triggerLabel?: string;
  /** The popover button's text while nothing is chosen (default "Choose…"). */
  placeholder?: string;
  /** Hide the visible label (the caller shows its own). */
  hideLabel?: boolean;
  /** A role pick shows its groups in place, with no popover button (for a
   * picker that already sits in its own dialog). */
  inline?: boolean;
  /** Player picks as a grid of two-line tiles: the name, then the viewer's
   * note with its Confirmed or Maybe icon. The chosen tile is filled, with
   * no check mark, so it never reads as a Confirmed guess. */
  tiles?: boolean;
  disabled?: boolean;
  /** Open a plain pick from a button, floating under it (a dropdown). */
  dropdown?: boolean;
};

export function BubblePicker({
  label,
  options,
  value,
  onChange,
  values,
  override = false,
  players = [],
  script,
  storyteller = false,
  kind,
  triggerLabel,
  placeholder = 'Choose…',
  hideLabel = false,
  inline = false,
  tiles = false,
  disabled = false,
  dropdown = false,
}: BubblePickerProps) {
  const id = useId();
  const labelId = id + '-label';
  const { kind: picked, groups } = buildBubbles({
    options,
    value,
    values,
    override,
    players,
    storyteller,
    kind,
  });
  const popover = (picked === 'role' || dropdown) && !values && !inline;
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const flat = groups.flatMap((g) => g.bubbles);
  const chosen = flat.find((b) => b.checked && !b.none);

  // Close the popover on a click outside it.
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const select = (b: Bubble) => {
    onChange(b.value);
    if (popover) {
      setOpen(false);
      trigger.current?.focus();
    }
  };

  const group = (
    <BubbleGroup
      labelId={labelId}
      groups={groups}
      storyteller={storyteller}
      script={script}
      disabled={disabled}
      multiple={!!values}
      tiles={tiles}
      focusOnMount={popover}
      onSelect={select}
      onEscape={
        popover
          ? () => {
              setOpen(false);
              trigger.current?.focus();
            }
          : undefined
      }
    />
  );

  return (
    <div
      className={cn('field bubble-field', dropdown && 'bubble-dropdown')}
      ref={wrapper}
    >
      <span id={labelId} className={hideLabel ? 'sr-only' : 'bubble-label'}>
        {label}
      </span>
      {popover ? (
        <>
          <button
            type="button"
            ref={trigger}
            className="bubble-trigger"
            aria-expanded={open}
            aria-controls={open ? id + '-popover' : undefined}
            aria-label={`${triggerLabel ?? label}: ${chosen?.name ?? placeholder}`}
            disabled={disabled}
            onClick={() => setOpen((o) => !o)}
          >
            <span
              className="bubble bubble-value"
              data-tone={chosen ? chosen.tone : 'empty'}
            >
              {chosen?.name ?? placeholder}
            </span>
            <ChevronDown aria-hidden="true" className="bubble-chevron" />
          </button>
          {open && (
            <div id={id + '-popover'} className="bubble-popover">
              {group}
            </div>
          )}
        </>
      ) : (
        group
      )}
    </div>
  );
}

function BubbleGroup({
  labelId,
  groups,
  storyteller,
  script,
  disabled,
  multiple,
  tiles,
  focusOnMount,
  onSelect,
  onEscape,
}: {
  labelId: string;
  groups: ReturnType<typeof buildBubbles>['groups'];
  storyteller: boolean;
  script?: string;
  disabled: boolean;
  multiple: boolean;
  tiles: boolean;
  focusOnMount: boolean;
  onSelect: (b: Bubble) => void;
  onEscape?: () => void;
}) {
  const id = useId();
  const flat = groups.flatMap((g) => g.bubbles);
  const stop = tabStop(flat);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // The bubble whose card shows: hovered, else focused.
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  // The option picked by a tap here: its check pops in (motion.css, Taps).
  const [picked, setPicked] = useState<string | null>(null);
  const active = flat.find((b) => b.value === (hovered ?? focused));

  const container = useRef<HTMLDivElement>(null);
  // The card hangs below the bubbles, so in a scrolled dialog it adds to the
  // scroll height. A press elsewhere (the dialog's submit) moves focus on
  // mouse down; dropping the card then would shrink the dialog and shift the
  // content under the pointer before the click lands. While a card shows, a
  // press defers its removal until the press ends.
  const pressing = useRef(false);
  const shown = !!active;
  useEffect(() => {
    if (!shown) return;
    const down = () => (pressing.current = true);
    const up = () => (pressing.current = false);
    document.addEventListener('mousedown', down, true);
    document.addEventListener('mouseup', up, true);
    return () => {
      pressing.current = false;
      document.removeEventListener('mousedown', down, true);
      document.removeEventListener('mouseup', up, true);
    };
  }, [shown]);
  const dropFocusCard = () => {
    if (!pressing.current) {
      setFocused(null);
      return;
    }
    // The click follows mouseup in the same task; clear after it.
    const later = () =>
      setTimeout(() => {
        if (!container.current?.contains(document.activeElement))
          setFocused(null);
      });
    document.addEventListener('mouseup', later, { once: true, capture: true });
  };
  // When the popover opens, focus its Tab stop (the checked bubble or first).
  useEffect(() => {
    if (focusOnMount)
      container.current
        ?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')
        ?.focus();
  }, [focusOnMount]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && onEscape) {
      // Close the popover, not the dialog around it.
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      onEscape();
      return;
    }
    const current = refs.current.findIndex(
      (el) => el === document.activeElement,
    );
    const next = nextIndex(flat.length, current, event.key);
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
  };

  let index = -1;
  return (
    <div
      ref={container}
      // A multi-pick is a group of checkboxes instead.
      role={multiple ? 'group' : 'radiogroup'}
      tabIndex={-1}
      aria-labelledby={labelId}
      aria-disabled={disabled || undefined}
      className={tiles ? 'bubble-groups bubble-tiles' : 'bubble-groups'}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHovered(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          dropFocusCard();
      }}
    >
      {groups.map((g) => (
        <div
          key={g.key}
          className="bubble-group"
          {...(g.title
            ? { role: 'group', 'aria-labelledby': `${id}-${g.key}` }
            : {})}
        >
          {g.title && (
            <p id={`${id}-${g.key}`} className="bubble-group-title">
              {g.title}
            </p>
          )}
          <div className="bubble-row">
            {g.bubbles.map((b) => {
              index++;
              const i = index;
              const description = describe(b, storyteller);
              const descId = `${id}-d${i}`;
              return (
                <button
                  key={b.value || 'none'}
                  type="button"
                  role={multiple ? 'checkbox' : 'radio'}
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  className="bubble"
                  data-tone={b.tone}
                  data-blocked={b.blocked || undefined}
                  aria-label={b.name}
                  aria-checked={b.checked}
                  aria-disabled={b.blocked || disabled || undefined}
                  aria-describedby={description ? descId : undefined}
                  tabIndex={i === stop ? 0 : -1}
                  onMouseEnter={() => setHovered(b.value)}
                  onFocus={() => setFocused(b.value)}
                  onClick={() => {
                    // A greyed bubble shows its card (reason) instead.
                    setFocused(b.value);
                    if (b.blocked || disabled) return;
                    setPicked(b.value);
                    onSelect(b);
                  }}
                >
                  {b.checked && !tiles && (
                    <Check
                      aria-hidden="true"
                      className={
                        'bubble-icon' + (picked === b.value ? ' tap-check' : '')
                      }
                    />
                  )}
                  {b.blocked && !tiles && (
                    <Ban aria-hidden="true" className="bubble-icon" />
                  )}
                  <span aria-hidden="true" className="bubble-name">
                    {b.blocked && tiles && (
                      <Ban aria-hidden="true" className="bubble-icon" />
                    )}
                    {b.name}
                  </span>
                  {b.sub && (
                    <small
                      aria-hidden="true"
                      className="bubble-sub"
                      data-sure={b.sure}
                    >
                      {b.sure === 'suspected' ? (
                        <CircleHelp className="bubble-sure" />
                      ) : b.sure ? (
                        <Check className="bubble-sure" />
                      ) : null}
                      <span>{b.sub}</span>
                    </small>
                  )}
                  {description && (
                    <span id={descId} className="sr-only">
                      {description}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {active && (
        <BubbleCard bubble={active} storyteller={storyteller} script={script} />
      )}
    </div>
  );
}

/** The card for the hovered or focused bubble. Decorative for screen readers:
 * each bubble's description carries the same team and reason. */
function BubbleCard({
  bubble: b,
  storyteller,
  script,
}: {
  bubble: Bubble;
  storyteller: boolean;
  script?: string;
}) {
  const live = useLiveText();
  const r = b.roleId ? role(b.roleId) : undefined;
  const curse = b.curseId ? curseDef(b.curseId) : undefined;
  // A player bubble carries its player's role only in Storyteller views
  // (buildBubbles leaves `roleId` unset in neutral mode).
  if (!r && !curse && !b.reason) return null;
  const isPlayer = !!b.sub;
  return (
    <div
      className="bubble-card"
      data-tone={b.tone}
      role="note"
      aria-label={`${b.name} card`}
    >
      <div className="bubble-card-head">
        <strong>{b.name}</strong>
        {storyteller && b.team && (
          <span className="bubble-card-team" data-tone={b.tone}>
            {isPlayer ? `${r!.name} · ` : ''}
            {teamLabel(b.team)}
          </span>
        )}
        {storyteller && curse && (
          <span className="bubble-card-team" data-tone="curse">
            Curse
          </span>
        )}
      </div>
      {storyteller && r && <RoleStrength id={r.id} script={script} />}
      {storyteller && curse && (
        <RoleStrength id={curse.id} script={script} curse />
      )}
      {r && (
        <p className="bubble-card-text">
          {live(`role.${r.id}.ability`, r.description)}
        </p>
      )}
      {curse && <p className="bubble-card-text">{curse.description}</p>}
      {b.reason && (
        <p
          className="bubble-card-reason"
          data-kind={b.blocked ? 'blocked' : b.soft ? 'override' : 'note'}
        >
          {b.blocked
            ? `Can’t pick: ${b.reason}`
            : b.soft
              ? `Allowed by the override: ${b.reason}`
              : b.reason}
        </p>
      )}
    </div>
  );
}
