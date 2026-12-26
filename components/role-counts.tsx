'use client';
// How many of each side the role set holds and how many the table needs, in
// one row that stays on screen while the tiles scroll under it. Storyteller
// only.
import type { CSSProperties } from 'react';

export type RoleCount = {
  key: string;
  name: string;
  team: 'good' | 'traveler' | 'evil' | 'curse';
  chosen: number;
  /** Unknown while the table is too small or too large for the script. */
  needed: number | null;
};

const stateOf = ({ chosen, needed }: RoleCount) =>
  needed === null
    ? undefined
    : chosen > needed
      ? 'over'
      : chosen < needed
        ? 'short'
        : 'full';

export function RoleCounts({ counts }: { counts: RoleCount[] }) {
  return (
    <ul
      className="role-counts"
      aria-label="Chosen and needed"
      style={{ '--across': counts.length } as CSSProperties}
    >
      {counts.map((c) => {
        const state = stateOf(c);
        return (
          <li key={c.key} data-team={c.team} data-state={state}>
            <span>{c.name}</span>
            <b className="figure">
              {c.chosen}
              {c.needed !== null && <i>/{c.needed}</i>}
            </b>
            {state === 'over' && <span className="sr-only"> too many</span>}
          </li>
        );
      })}
    </ul>
  );
}
