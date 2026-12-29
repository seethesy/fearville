'use client';
// Choosing a role: the sheet a player's Notes and a night guess share. It has
// a search and a side filter above, then a wall of role tiles, which a public
// claim shares. A guess is about somebody else and a claim can be a lie, so no
// icon ever takes a team color here.
import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { FitName, tileRoom } from '@/components/fit-name';
import { RoleIcon } from '@/components/role-icon';
import { useRoleName } from '@/components/role-text';
import { Sheet } from '@/components/ui/sheet';
import { TEAM_NAMES, TEAM_ORDER } from '@/lib/game/types/setup';
import { inRoleOrder } from '@/lib/game/role-order';
import type { scriptRoles } from '@/lib/game/types';

type Role = ReturnType<typeof scriptRoles>[number];

/** A wall of role tiles, four across, with the chosen one lit. */
export function RoleTiles({
  label,
  roles,
  among = roles,
  value,
  onPick,
}: {
  /** What the choice is, for a screen reader. */
  label: string;
  roles: readonly Role[];
  /** Every role a search is over, so that the tiles keep their size in it. */
  among?: readonly Role[];
  /** The chosen role's id, or '' for none. */
  value: string;
  onPick: (role: string) => void;
}) {
  const nameOf = useRoleName();
  return (
    <div
      className="role-tiles fit-tiles is-four"
      style={tileRoom(among.map((r) => nameOf(r.id, r.name)))}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A named group of buttons, not form fields.
      role="group"
      aria-label={label}
    >
      {inRoleOrder(roles, (r) => r.id).map((r) => (
        <button
          key={r.id}
          type="button"
          className="role-tile fit-box notched"
          aria-pressed={r.id === value}
          onClick={() => onPick(r.id)}
        >
          <RoleIcon role={r.id} tone="neutral" />
          <FitName name={nameOf(r.id, r.name)} className="role-tile-name" />
        </button>
      ))}
    </div>
  );
}

export function RoleSheet({
  open,
  onClose,
  title,
  lead,
  label,
  roles,
  value,
  none,
  onPick,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** A picture before the title. */
  lead?: ReactNode;
  /** What the choice is, for a screen reader. */
  label: string;
  roles: readonly Role[];
  /** The chosen role's id, or '' for none. */
  value: string;
  /** Offers taking the role off again, in these words. */
  none?: string;
  onPick: (role: string) => void;
  /** A line under the tiles. */
  children?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [side, setSide] = useState('');
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery('');
      setSide('');
    }
  }
  const nameOf = useRoleName();
  const words = query.trim().toLowerCase();
  const sides = TEAM_ORDER.filter((team) => roles.some((r) => r.team === team));
  const found = roles.filter(
    (r) =>
      (!side || r.team === side) &&
      nameOf(r.id, r.name).toLowerCase().includes(words),
  );
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={title}
      lead={lead}
      tools={
        <>
          <label className="role-search">
            <Search aria-hidden="true" />
            <span className="sr-only">Search the roles</span>
            <input
              type="search"
              placeholder="Search the roles"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A row of buttons, not form fields. */}
          <div className="role-sides" role="group" aria-label="Side">
            {['', ...sides].map((team) => (
              <button
                key={team}
                type="button"
                className="chip"
                aria-pressed={side === team}
                onClick={() => setSide(team)}
              >
                {team ? TEAM_NAMES[team as Role['team']] : 'All'}
              </button>
            ))}
          </div>
        </>
      }
      footer={
        none &&
        value && (
          <button
            type="button"
            className="secondary"
            onClick={() => onPick('')}
          >
            {none}
          </button>
        )
      }
    >
      <RoleTiles
        label={label}
        roles={found}
        among={roles}
        value={value}
        onPick={onPick}
      />
      <p className="muted" aria-live="polite" hidden={found.length > 0}>
        {found.length ? '' : 'No role matches here.'}
      </p>
      {children}
    </Sheet>
  );
}
