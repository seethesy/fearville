'use client';
// Role placement in the Storyteller's Seats step: the chip for a role or a
// curse (on a seat or still to place), and the To place card with the roles
// and curses of the role set that no seat holds yet. A chip is a button: tap
// it to hold it, then tap a seat; or drag it onto a seat. Storyteller-only.
import { useId, type DragEvent, type ReactNode } from 'react';
import { CircleCheck } from 'lucide-react';
import { curseDef, role } from '@/lib/game/types';
import { toneOf } from './bubble-picker-model';
import { CurseIcon, RoleIcon } from './role-icon';

/** A role or curse the Storyteller holds: `from` is its seat's player id, or '' in To place. */
export type PlaceItem = { kind: 'role' | 'curse'; id: string; from: string };

// Drag data of a role or curse chip (a PlaceItem as JSON); the seat order's
// drop targets ignore it.
export const PLACE_DRAG = 'application/x-fearville-place';

export const placeName = (item: { kind: 'role' | 'curse'; id: string }) =>
  item.kind === 'role'
    ? (role(item.id)?.name ?? item.id)
    : (curseDef(item.id)?.name ?? item.id);

export function PlaceChip({
  item,
  held,
  label,
  target = false,
  pending = false,
  disabled = false,
  onClick,
  onDragStart,
  onDragEnd,
}: {
  item: PlaceItem;
  /** Held: tapped or dragged, waiting for a seat. */
  held: boolean;
  /** The accessible name; it says where the chip is, or what a tap does. */
  label: string;
  /** Another chip is held and a tap here places it on this chip's seat. */
  target?: boolean;
  pending?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
}) {
  const team = item.kind === 'curse' ? 'curse' : toneOf(role(item.id)?.team);
  return (
    <button
      type="button"
      className={
        'place-chip' +
        (target ? ' is-target' : '') +
        (pending ? ' action-pending' : '')
      }
      data-team={team}
      data-place-chip={`${item.kind}:${item.id}`}
      aria-label={label}
      aria-pressed={target ? undefined : held}
      aria-busy={pending || undefined}
      disabled={disabled}
      draggable={!disabled}
      onClick={onClick}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      {item.kind === 'role' ? (
        <RoleIcon role={item.id} tone="team" />
      ) : (
        <CurseIcon curse={item.id} tone="team" />
      )}
      <span>{placeName(item)}</span>
    </button>
  );
}

/**
 * The To place card: its title, how many of the role set's roles and curses
 * are on seats, and a chip for each one still to place.
 */
export function ToPlace({
  roles,
  curses,
  placedRoles,
  placedCurses,
  hasSet,
  chip,
}: {
  /** The role set's roles and curses that no seat holds. */
  roles: readonly string[];
  curses: readonly string[];
  placedRoles: number;
  placedCurses: number;
  /** A role set is saved (the Roles step). */
  hasSet: boolean;
  chip: (item: PlaceItem) => ReactNode;
}) {
  const titleId = useId();
  const totalRoles = placedRoles + roles.length;
  const totalCurses = placedCurses + curses.length;
  return (
    <section className="panel to-place" aria-labelledby={titleId}>
      <div className="to-place-head">
        <h2 id={titleId}>To place</h2>
        <span className="players-count">
          {placedRoles} of {totalRoles} roles
        </span>
        {totalCurses > 0 && (
          <span className="players-count" data-team="curse">
            {placedCurses} of {totalCurses} curses
          </span>
        )}
      </div>
      {!hasSet ? (
        <p className="muted">Choose a role set in the Roles step.</p>
      ) : roles.length + curses.length ? (
        <div className="to-place-chips">
          {roles.map((id) => chip({ kind: 'role', id, from: '' }))}
          {curses.map((id) => chip({ kind: 'curse', id, from: '' }))}
        </div>
      ) : (
        <p className="to-place-done">
          <CircleCheck aria-hidden="true" />
          Everything is placed.
        </p>
      )}
    </section>
  );
}
