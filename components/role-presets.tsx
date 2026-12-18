'use client';
// The Storyteller's role presets and role set, Horrors of Fearville only.
// `PresetPicker` is the Roles step's preset dropdown: the three presets for
// the version and seated count, each with its balance verdict (none for
// other counts). Choosing one sets the role set and the curses to place,
// never a seat. `RoleSetSummary` lists each role of the set with its seat,
// for the Seats step. Both are self-contained (they take the game view and
// post table actions).
import { useState } from 'react';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { presetsFor } from '@/lib/game/hof/presets';
import { teamStrength } from '@/lib/game/hof/strength';
import { curseDef, isHorrorsScript, role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { BubblePicker } from './bubble-picker';

const signed = (n: number) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2);
const verdictOf = (
  game: GameView,
  roles: readonly string[],
  curses: readonly string[],
) =>
  teamStrength({
    roles: [...roles],
    curses: [...curses],
    script: game.script,
    players: game.players.length,
  });

export function PresetPicker({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  if (!game.host || game.phase !== 'lobby' || !isHorrorsScript(game.script))
    return null;
  const players = game.players.length;
  const presets = presetsFor(game.script, players);
  const set = game.roleSet;
  async function choose(id: string) {
    if (!id || id === set?.preset) return;
    setPending(true);
    setError('');
    try {
      const r = await actionFetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'choosePreset',
          preset: id,
          version: game.version,
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw Error(d.error || 'Could not choose the preset.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
      await refresh();
    } finally {
      setPending(false);
    }
  }
  const custom = game.customRoleDistribution
    ? 'Presets use the standard role distribution. Restore it to choose one.'
    : undefined;
  return (
    <div className="roles-pick roles-pick-preset">
      <BubblePicker
        label="Preset"
        dropdown
        options={presets.map((p) => {
          const verdict = verdictOf(game, p.roles, p.curses);
          return {
            value: p.id,
            label: p.name,
            ...(verdict?.verdict
              ? {
                  sub:
                    verdict.verdict +
                    (verdict.lean !== null ? ` (${signed(verdict.lean)})` : ''),
                }
              : {}),
            ...(custom ? { disabled: true, reason: custom } : {}),
          };
        })}
        value={set?.preset ?? ''}
        placeholder={
          !presets.length
            ? `None for ${players} players`
            : set
              ? 'Custom'
              : 'Choose…'
        }
        disabled={!presets.length || !online || pending}
        onChange={(id) => void choose(id)}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The saved role set: each role with its seat, and the curses to place. */
export function RoleSetSummary({ game }: { game: GameView }) {
  const set = game.roleSet;
  if (!game.host || game.phase !== 'lobby' || !set) return null;
  const players = game.players.length;
  const seatOf = (id: string) => game.players.find((p) => p.role === id);
  const placed = set.roles.filter((id) => seatOf(id)).length;
  const strength = verdictOf(game, set.roles, set.curses);
  const chosen = presetsFor(game.script, players).find(
    (p) => p.id === set.preset,
  );
  return (
    <section className="panel role-set" aria-label="Role set">
      <h3>
        Role set
        {chosen ? `: ${chosen.name}` : set.preset ? '' : ' (edited)'}
      </h3>
      <p className="muted">
        {placed} of {set.roles.length} roles on seats
        {set.roles.length !== players ? ` · ${players} players are seated` : ''}
        {strength?.verdict
          ? ` · ${strength.verdict}${strength.lean !== null ? ` (${signed(strength.lean)})` : ''}`
          : ''}
      </p>
      <ul className="role-set-list">
        {set.roles.map((id) => {
          const seat = seatOf(id);
          return (
            <li key={id}>
              <span>{role(id)?.name ?? id}</span>
              <small>
                {seat ? `Seat ${seat.seat} · ${seat.name}` : 'Not on a seat'}
              </small>
            </li>
          );
        })}
      </ul>
      <p>
        <strong>Curses to place:</strong>{' '}
        {set.curses.length
          ? set.curses.map((id) => curseDef(id)?.name ?? id).join(', ')
          : 'none'}
      </p>
    </section>
  );
}
