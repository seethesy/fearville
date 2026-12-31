'use client';
// Role placement in the Storyteller's Seats step: the chip for a role or a
// curse (on a player or still to place), and the tray with the roles and
// curses of the role set that nobody holds yet. A chip is a button: tap it
// to hold it, then tap a player; or drag it there. The tray also takes a
// role or a curse back from a player. Storyteller-only.
import { Fragment, useId, type ReactNode } from 'react';
import type { useDragPlace } from '@/hooks/use-drag-place';
import { curseDef, role } from '@/lib/game/types';
import { inRoleOrder } from '@/lib/game/role-order';
import { cn } from '@/lib/utils';
import { toneOf } from './bubble-picker-model';
import { CurseMark } from './curse-mark';
import { FitName } from './fit-name';
import { CurseIcon, RoleIcon } from './role-icon';

/** A role or curse the Storyteller holds: `from` is its player's id, or '' in the tray. */
export type PlaceItem = { kind: 'role' | 'curse'; id: string; from: string };
/** The tray's `data-drop` name. */
export const TRAY = 'tray';

export const placeName = (item: { kind: 'role' | 'curse'; id: string }) =>
  item.kind === 'role'
    ? (role(item.id)?.name ?? item.id)
    : (curseDef(item.id)?.name ?? item.id);

export function PlaceChip({
  item,
  held,
  label,
  target = false,
  blocked = false,
  lifted = false,
  pending = false,
  disabled = false,
  drag,
  onClick,
}: {
  item: PlaceItem;
  /** Tapped and waiting for a player. */
  held: boolean;
  /** The accessible name; it says where the chip is, or what a tap does. */
  label: string;
  /** Another chip is held and a tap here places it on this chip's player. */
  target?: boolean;
  /** Another chip is held and cannot go on this chip's player: a tap says why. */
  blocked?: boolean;
  /** Being dragged. */
  lifted?: boolean;
  pending?: boolean;
  disabled?: boolean;
  drag: ReturnType<ReturnType<typeof useDragPlace>['source']>;
  onClick: () => void;
}) {
  const curse = item.kind === 'curse' ? curseDef(item.id) : undefined;
  const team = item.kind === 'curse' ? 'curse' : toneOf(role(item.id)?.team);
  return (
    <button
      type="button"
      className={cn(
        'place-chip',
        target && 'is-target',
        blocked && 'is-blocked',
        pending && 'action-pending',
      )}
      {...drag}
      data-drag-item=""
      data-team={team}
      data-place-chip={`${item.kind}:${item.id}`}
      data-lifted={lifted || undefined}
      aria-label={label}
      aria-pressed={target || blocked ? undefined : held}
      aria-busy={pending || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {item.kind === 'role' ? (
        <RoleIcon role={item.id} tone="team" />
      ) : (
        <CurseIcon curse={item.id} tone="team" />
      )}
      <span className="place-chip-name">
        <FitName name={placeName(item)} />
        {curse && <CurseMark curse={curse} />}
      </span>
    </button>
  );
}

/**
 * The tray: how many roles and curses are left to place, a chip for each,
 * and, while one from a player is held, the way to take it off them.
 */
export function ToPlace({
  roles,
  curses,
  over,
  say,
  chip,
  takeOff,
}: {
  /** The role set's roles and curses that nobody holds. */
  roles: readonly string[];
  curses: readonly string[];
  /** Something is held over the tray that it takes. */
  over: boolean;
  /** What to do with the held chip, or why it cannot go where it was put. */
  say?: string;
  chip: (item: PlaceItem) => ReactNode;
  /** Takes the held chip off its player. */
  takeOff?: ReactNode;
}) {
  const titleId = useId();
  const left = roles.length + curses.length;
  return (
    <section
      className="to-place"
      aria-labelledby={titleId}
      data-drop={TRAY}
      data-over={over || undefined}
    >
      <h2 id={titleId}>
        To place <span className="figure">{left}</span>
      </h2>
      <p className="to-place-say" aria-live="polite">
        {say}
      </p>
      <div className="place-chips">
        {takeOff}
        {inRoleOrder(roles, (id) => id).map((id) =>
          chip({ kind: 'role', id, from: '' }),
        )}
        {curses.map((id, i) => (
          <Fragment key={i}>{chip({ kind: 'curse', id, from: '' })}</Fragment>
        ))}
      </div>
    </section>
  );
}
