'use client';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { choosable } from '@/lib/game/eligibility';
import { role, type Option } from '@/lib/game/types';
import { type TableContext } from './display.tsx';

type Players = TableContext['game']['players'];

/**
 * Players to choose from, as tiles with their role under the name. Only the
 * players the rules allow are here; with the rules overridden everyone is,
 * each with the reason they are not normally allowed, and one the server
 * always refuses cannot be pressed.
 */
export function PickTiles({
  label,
  most,
  options,
  chosen,
  override,
  players,
  onChange,
}: {
  label: string;
  /** How many may be chosen, or Infinity; one more replaces the last. */
  most: number;
  options: Option[];
  chosen: string[];
  override: boolean;
  players: Players;
  onChange: (ids: string[]) => void;
}) {
  const press = (id: string) =>
    onChange(
      chosen.includes(id)
        ? chosen.filter((x) => x !== id)
        : [...chosen.slice(0, most - 1), id],
    );
  return (
    <div className="night-field">
      <h4 className="night-label">
        <span>{label}</span>
        {most > 1 && (
          <span className="figure" aria-hidden="true">
            {Number.isFinite(most) ? `${chosen.length}/${most}` : chosen.length}
          </span>
        )}
      </h4>
      <PlayerTiles label={label} across={4}>
        {options.flatMap((o) => {
          const player = players.find((p) => p.id === o.value);
          const on = chosen.includes(o.value);
          if (!player || (o.disabled && !override && !on)) return [];
          return (
            <PlayerTile
              key={o.value}
              player={{
                id: player.id,
                name: player.name,
                avatar: player.avatar,
                backdrop: player.backdrop,
                dead: !player.alive,
              }}
              chosen={on}
              unavailable={
                !on && !choosable(o, override) ? o.reason : undefined
              }
              note={
                <small>{o.reason ?? role(player.role ?? '')?.name ?? ''}</small>
              }
              onChoose={() => press(o.value)}
            />
          );
        })}
      </PlayerTiles>
    </div>
  );
}
