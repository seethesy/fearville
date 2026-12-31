'use client';
import { Check, CircleHelp } from 'lucide-react';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { useNotebook } from '@/components/player-notes';
import { role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

type Options = NonNullable<GameView['nightChoice']>['options'];

/** What this player already knows or guessed about a seat: a Haunt the
 * Horror sees, the role a dead player had where Loki sees it, or their own
 * note. Never the role or team of a player they know nothing of. */
function useOwnNotes(game: GameView) {
  const guesses = useNotebook(game)?.players ?? {};
  return (option: Options[number]) => {
    const guess = guesses[option.id];
    const was = game.deadRoles?.find((d) => d.player === option.id)?.role;
    const known = option.knownRole ?? role(was ?? '')?.name;
    const name = known ?? role(guess?.role ?? '')?.name;
    if (!name) return null;
    const sure = known
      ? option.knownRole
        ? 'known Haunt'
        : 'their role'
      : guess?.confidence === 'confirmed'
        ? 'confirmed'
        : guess?.confidence === 'suspected'
          ? 'maybe'
          : '';
    return (
      <small className="tile-note" data-sure={sure || undefined}>
        {sure === 'maybe' ? (
          <CircleHelp aria-hidden="true" />
        ) : (
          sure && <Check aria-hidden="true" />
        )}
        <span>{name}</span>
        {sure && <span className="sr-only">, {sure}</span>}
      </small>
    );
  };
}

/** The players a night choice may name, in seat order, with their pictures.
 * One who cannot be chosen is gray and says why, or for all of them only what
 * `barred` says. */
export function ChoiceTiles({
  game,
  label,
  options,
  chosen,
  barred,
  onChoose,
}: {
  game: GameView;
  label: string;
  options: Options;
  chosen: string[];
  barred?: string;
  onChoose: (id: string) => void;
}) {
  const note = useOwnNotes(game);
  const seats = new Map(game.players.map((p) => [p.id, p]));
  return (
    <PlayerTiles label={label} across={options.length > 12 ? 4 : 3}>
      {options.map((option) => {
        const seat = seats.get(option.id);
        const dead = seat ? !seat.alive : false;
        return (
          <PlayerTile
            key={option.id}
            player={{
              id: option.id,
              name: option.name,
              avatar: seat?.avatar,
              backdrop: seat?.backdrop,
              dead,
            }}
            chosen={chosen.includes(option.id)}
            unavailable={
              option.eligible
                ? undefined
                : (barred ??
                  (option.id === game.me
                    ? 'You can’t choose yourself.'
                    : dead
                      ? 'Dead'
                      : 'Not tonight'))
            }
            note={note(option)}
            onChoose={() => onChoose(option.id)}
          />
        );
      })}
    </PlayerTiles>
  );
}
