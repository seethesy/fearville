'use client';
import type { CSSProperties } from 'react';
import type { Team } from '@/lib/game/types';
import { PlayerAvatar } from '../player-avatar';
import { toneOf } from '../bubble-picker-model';

export type Winner = {
  id: string;
  name: string;
  avatar?: string;
  backdrop?: string;
  alive?: boolean;
  /** The role's name. */
  role?: string;
  team?: Team;
};

/** From this many winners on, five stand in a row and not four. */
const MANY = 13;

export const isTraveler = (p: Winner) => toneOf(p.team) === 'traveler';

export function RoleName({ player }: { player: Winner }) {
  return (
    <span className="ending-role" data-tone={toneOf(player.team)}>
      {player.role || 'Unassigned'}
    </span>
  );
}

/**
 * Everybody who won, each with their picture and role; a Traveler among them
 * is marked. `me` is the viewer's own seat. `arrives` holds when each one
 * comes in, while the ending's entrance plays.
 */
export function WinnerList({
  winners,
  me,
  arrives,
}: {
  winners: readonly Winner[];
  me?: string;
  arrives?: readonly number[];
}) {
  return (
    <ul className="winner-list" data-many={winners.length >= MANY || undefined}>
      {winners.map((p, i) => (
        <li
          key={p.id}
          data-mine={p.id === me || undefined}
          data-entrance={arrives ? 'won' : undefined}
          style={
            arrives
              ? ({ '--game-end-at': `${arrives[i]}ms` } as CSSProperties)
              : undefined
          }
        >
          <PlayerAvatar
            avatar={p.avatar}
            backdrop={p.backdrop}
            id={p.id}
            dead={p.alive === false}
          />
          <strong>
            {p.id === me ? 'You' : p.name}
            {p.alive === false && <span className="sr-only">, dead</span>}
          </strong>
          <RoleName player={p} />
          {isTraveler(p) && <span className="traveler-mark">Traveler</span>}
        </li>
      ))}
    </ul>
  );
}
