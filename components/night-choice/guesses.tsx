'use client';
import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { PlayerAvatar } from '@/components/player-avatar';
import { RoleIcon } from '@/components/role-icon';
import { RoleSheet } from '@/components/role-sheet';
import { useRoleName } from '@/components/role-text';
import { Sheet } from '@/components/ui/sheet';
import { role, rolesWith } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { ChoiceTiles } from './tiles.tsx';

export type Guess = { player: string; role: string };
type Prompt = NonNullable<GameView['nightChoice']>;
/** What the rows ask for: whom, and which roles. */
type Asked = Pick<Prompt, 'guesses' | 'members' | 'guessRoles' | 'options'>;

/** The rows a choice opens with: its sent guesses, a row for each fixed
 * player, or as many roles as are to be named. */
export function guessesOf(prompt: Prompt): Guess[] {
  const sent = prompt.choice?.guesses;
  if (prompt.guesses === 'members')
    return prompt.members.map((m) => ({
      player: m.id,
      role: sent?.find((g) => g.player === m.id)?.role ?? '',
    }));
  if (sent?.length) return sent;
  return Array.from({ length: prompt.guessRoles?.count ?? 1 }, () => ({
    player: '',
    role: '',
  }));
}
/** The rows that are complete. */
export const filledGuesses = (prompt: Prompt, rows: Guess[]) =>
  rows.filter((g) => g.role && (g.player || prompt.guesses === 'roles'));
/** Whether the rows can be sent. */
export function guessesReady(prompt: Prompt, rows: Guess[]) {
  const filled = filledGuesses(prompt, rows);
  if (prompt.guessRoles) return filled.length === prompt.guessRoles.count;
  if (prompt.guesses === 'members')
    return filled.length === prompt.members.length;
  return (
    filled.length > 0 &&
    !halfGuessed(rows) &&
    new Set(filled.map((g) => g.player)).size === filled.length
  );
}
/** A row with a player and no role, or the other way round. */
export const halfGuessed = (rows: Guess[]) =>
  rows.some((g) => !g.player !== !g.role);

/** Guesses of a player and their role: one row each, whose two parts open a
 * sheet of players and a sheet of roles. A choice about fixed players names
 * them itself, and one that names roles alone has no players. */
export function NightGuesses({
  game,
  prompt,
  rows,
  busy,
  verdict,
  onChange,
}: {
  game: GameView;
  prompt: Asked;
  rows: Guess[];
  busy: boolean;
  /** What stands under a row: for the Storyteller, whether it is right. */
  verdict?: (row: Guess) => ReactNode;
  onChange: (rows: Guess[]) => void;
}) {
  const nameOf = useRoleName();
  // The part of the row whose sheet is open.
  const [picking, setPicking] = useState<{
    row: number;
    part: 'player' | 'role';
  } | null>(null);
  const rolesOnly = prompt.guesses === 'roles';
  const fixed = rolesOnly || prompt.guesses === 'members';
  const at = picking?.row ?? 0;
  const set = (row: number, value: Partial<Guess>) =>
    onChange(rows.map((r, i) => (i === row ? { ...r, ...value } : r)));
  const seat = (id: string) => game.players.find((p) => p.id === id);
  const nameFor = (id: string) =>
    prompt.members.find((m) => m.id === id)?.name ??
    prompt.options.find((p) => p.id === id)?.name ??
    '';
  const roleFor = (id: string) => (id ? nameOf(id, role(id)?.name ?? id) : '');
  const rest = rows.filter((_, i) => i !== at);
  const others = rest.map((r) => r.player);
  // One row for each player there is to guess, and never the same one twice.
  const free = prompt.options.filter((p) => p.eligible);
  const offered = rolesWith(game.script, game.formerRoles).filter(
    (r) =>
      !rolesOnly ||
      (prompt.guessRoles?.roles.includes(r.id) &&
        !rest.some((x) => x.role === r.id)),
  );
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
            {rolesOnly ? null : fixed ? (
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
              aria-label={`${rolesOnly ? `Role ${i + 1}` : `Guess ${i + 1}, role`}: ${roleFor(row.role) || 'Choose a role'}`}
              disabled={busy}
              onClick={() => setPicking({ row: i, part: 'role' })}
            >
              {row.role && <RoleIcon role={row.role} tone="neutral" />}
              <span>{roleFor(row.role) || 'Choose a role'}</span>
              <ChevronDown aria-hidden="true" />
            </button>
            {verdict?.(row)}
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
      {!fixed && rows.length < free.length && (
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
          options={free.filter((p) => !others.includes(p.id))}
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
        roles={offered}
        value={rows[at]?.role ?? ''}
        onPick={(id) => {
          set(at, { role: id });
          setPicking(null);
        }}
      />
    </div>
  );
}
