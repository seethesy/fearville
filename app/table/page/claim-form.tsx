'use client';
// The parts of a declaration's form that the player who makes one shares with
// the Storyteller who makes one for them.
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import type { TableContext } from './display.tsx';

/** The declarations there are, each with what it does or why it is closed. */
export function ClaimList({
  claims,
  onPick,
}: {
  claims: readonly {
    key: string;
    title: string;
    note?: string;
    /** It cannot be picked. */
    off?: boolean;
  }[];
  onPick: (key: string) => void;
}) {
  return (
    <ul className="deed-list" aria-label="Declarations">
      {claims.map((c) => (
        <li key={c.key}>
          <button
            type="button"
            className="secondary full deed-claim"
            disabled={c.off}
            onClick={() => onPick(c.key)}
          >
            <strong>{c.title}</strong>
            <span>{c.note}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The players to choose from, by id, in the order given. */
export function SeatTiles({
  label,
  ids,
  players,
  chosen,
  onChoose,
}: {
  label: string;
  ids: readonly string[];
  players: TableContext['game']['players'];
  chosen: unknown;
  onChoose: (id: string) => void;
}) {
  return (
    <PlayerTiles label={label} across={ids.length > 12 ? 4 : 3}>
      {ids.map((id) => {
        const seat = players.find((p) => p.id === id);
        return seat ? (
          <PlayerTile
            key={id}
            player={{ ...seat, dead: !seat.alive }}
            chosen={chosen === id}
            onChoose={() => onChoose(id)}
          />
        ) : null;
      })}
    </PlayerTiles>
  );
}
