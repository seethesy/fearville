'use client';
/* oxlint-disable jsx-a11y/prefer-tag-over-role -- A named group of buttons, not form fields. */
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { tileRoom } from '@/components/fit-name';
import { PlayerAvatar } from '@/components/player-avatar';

/** Tiles that choose a player, three or four across. */
export function PlayerTiles({
  label,
  across = 3,
  roles = [],
  children,
}: {
  label: string;
  across?: 3 | 4;
  /** The names of the roles the tiles show, where they do. */
  roles?: readonly string[];
  children: ReactNode;
}) {
  return (
    <div
      className="player-tiles fit-tiles"
      style={tileRoom(roles)}
      role="group"
      aria-label={label}
      data-across={across}
    >
      {children}
    </div>
  );
}

/**
 * One player in a grid of choices. A chosen tile has the gold frame, a glow
 * and a check; a dead player's picture is gray and the tile says "Dead"; a
 * player who cannot be chosen is dim, cannot be pressed and shows why.
 */
export function PlayerTile({
  player,
  chosen = false,
  unavailable,
  note,
  onChoose,
}: {
  player: {
    id: string;
    name: string;
    avatar?: string;
    backdrop?: string;
    dead?: boolean;
  };
  chosen?: boolean;
  /** Why this player cannot be chosen, in a few words. */
  unavailable?: string;
  /** A line of the viewer's own under the name, such as a guess. */
  note?: ReactNode;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      className="player-tile fit-box notched"
      aria-pressed={chosen}
      disabled={!!unavailable}
      data-dead={player.dead || undefined}
      onClick={onChoose}
    >
      <PlayerAvatar
        id={player.id}
        avatar={player.avatar}
        backdrop={player.backdrop}
        dead={player.dead}
      />
      <strong>{player.name}</strong>
      {player.dead && unavailable !== 'Dead' && <small>Dead</small>}
      {unavailable ? <small>{unavailable}</small> : note}
      {chosen && (
        <span className="player-tile-check">
          <Check aria-hidden="true" />
        </span>
      )}
    </button>
  );
}
