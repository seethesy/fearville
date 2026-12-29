'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { RoleIcon } from '@/components/role-icon';
import { RoleSheet } from '@/components/role-sheet';
import { useRoleName } from '@/components/role-text';
import { Sheet } from '@/components/ui/sheet';
import { role, scriptRoles } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { ChoiceTiles } from './tiles.tsx';

export type Guess = { player: string; role: string };
type Prompt = NonNullable<GameView['nightChoice']>;

/** Guesses of a player and their role: one row each, whose two parts open a
 * sheet of players and a sheet of roles. A choice about fixed players names
 * them itself. */
export function NightGuesses({
  game,
  prompt,
  rows,
  busy,
  onChange,
}: {
  game: GameView;
  prompt: Prompt;
  rows: Guess[];
  busy: boolean;
  onChange: (rows: Guess[]) => void;
}) {
  const nameOf = useRoleName();
  // The part of the row whose sheet is open.
  const [picking, setPicking] = useState<{
    row: number;
    part: 'player' | 'role';
  } | null>(null);
  const fixed = prompt.guesses === 'members';
  const at = picking?.row ?? 0;
  const set = (row: number, value: Partial<Guess>) =>
    onChange(rows.map((r, i) => (i === row ? { ...r, ...value } : r)));
  const seat = (id: string) => game.players.find((p) => p.id === id);
  const nameFor = (id: string) =>
    prompt.members.find((m) => m.id === id)?.name ??
    prompt.options.find((p) => p.id === id)?.name ??
    '';
  const roleFor = (id: string) => (id ? nameOf(id, role(id)?.name ?? id) : '');
  const others = rows.filter((_, i) => i !== at).map((r) => r.player);
  return (
    <div className="night-guesses">
      {rows.map((row, i) => {
        const player = nameFor(row.player);
        const picture = row.player && (
          <span className="guess-picture">
            <PlayerAvatar
              id={row.player}
              avatar={seat(row.player)?.avatar}
              backdrop={seat(row.player)?.backdrop}
            />
          </span>
        );
        return (
          <div className="panel night-guess" key={i}>
            {fixed ? (
              <span className="guess-part">
                {picture}
                <strong>{player}</strong>
              </span>
            ) : (
              <button
                type="button"
                className="secondary guess-part"
                aria-haspopup="dialog"
                aria-label={`Guess ${i + 1}, player: ${player || 'Choose a player'}`}
                disabled={busy}
                onClick={() => setPicking({ row: i, part: 'player' })}
              >
                {picture}
                <span>{player || 'Choose a player'}</span>
                <ChevronDown aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="secondary guess-part"
              aria-haspopup="dialog"
              aria-label={`Guess ${i + 1}, role: ${roleFor(row.role) || 'Choose a role'}`}
              disabled={busy}
              onClick={() => setPicking({ row: i, part: 'role' })}
            >
              {row.role && <RoleIcon role={row.role} tone="neutral" />}
              <span>{roleFor(row.role) || 'Choose a role'}</span>
              <ChevronDown aria-hidden="true" />
            </button>
            {!fixed && rows.length > 1 && (
              <button
                type="button"
                className="text-action"
                aria-label={`Remove guess ${i + 1}`}
                disabled={busy}
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            )}
          </div>
        );
      })}
      {!fixed && rows.length < (prompt.guessLimit ?? 15) && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => onChange([...rows, { player: '', role: '' }])}
        >
          Add a guess
        </button>
      )}
      <Sheet
        open={picking?.part === 'player'}
        onOpenChange={(open) => {
          if (!open) setPicking(null);
        }}
        title="Choose a player"
      >
        <ChoiceTiles
          game={game}
          label="Choose a player"
          options={prompt.options.filter(
            (p) => p.eligible && !others.includes(p.id),
          )}
          chosen={[rows[at]?.player ?? '']}
          onChoose={(id) => {
            set(at, { player: id });
            setPicking(null);
          }}
        />
      </Sheet>
      <RoleSheet
        open={picking?.part === 'role'}
        onClose={() => setPicking(null)}
        title={
          rows[at]?.player
            ? `${nameFor(rows[at].player)}’s role`
            : 'Choose a role'
        }
        label="Choose a role"
        roles={scriptRoles(game.script)}
        value={rows[at]?.role ?? ''}
        onPick={(id) => {
          set(at, { role: id });
          setPicking(null);
        }}
      />
    </div>
  );
}
