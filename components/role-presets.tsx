'use client';
// FEAR-64: the Storyteller's role presets and role set, Horrors of Fearville
// only. The three presets for the version and seated count show as bubbles
// with their balance verdict; none show for other counts. Choosing one sets
// the role set and the curses to place, never a seat. Self-contained (it
// takes the game view and posts table actions) so the shared bubble picker
// (FEAR-67) and the lobby redesign (FEAR-57) can adopt it.
import { useState } from 'react';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { presetsFor } from '@/lib/game/hof/presets';
import { teamStrength } from '@/lib/game/hof/strength';
import { curseDef, isHorrorsScript, role } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';

const signed = (n: number) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2);

export function RolePresets({
  game,
  refresh,
  onEdit,
}: {
  game: GameView;
  refresh: () => Promise<void>;
  /** Opens the role set editor (the Seats tab). */
  onEdit?: () => void;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  if (!game.host || game.phase !== 'lobby' || !isHorrorsScript(game.script))
    return null;
  const players = game.players.length;
  const presets = presetsFor(game.script, players);
  const set = game.roleSet;
  if (!presets.length && !set) return null;
  const verdictOf = (roles: readonly string[], curses: readonly string[]) =>
    teamStrength({
      roles: [...roles],
      curses: [...curses],
      script: game.script,
      players,
    });
  async function choose(id: string) {
    setPending(id);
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
      setPending('');
    }
  }
  const seatOf = (id: string) => game.players.find((p) => p.role === id);
  const placed = set ? set.roles.filter((id) => seatOf(id)).length : 0;
  const setStrength = set ? verdictOf(set.roles, set.curses) : null;
  const chosen = presets.find((p) => p.id === set?.preset);
  return (
    <section
      className="role-presets"
      aria-label="Role presets (Storyteller only)"
    >
      {presets.length > 0 && (
        <>
          <h3>Role presets</h3>
          <p className="muted">
            Balanced role sets for {players} players. A preset sets the roles
            and curses; you still place each role on a seat.
          </p>
          {game.customRoleDistribution && (
            <p className="muted">
              Presets use the standard role distribution. Restore it in Seats to
              choose one.
            </p>
          )}
          <fieldset className="role-preset-options">
            <legend className="sr-only">Role presets</legend>
            {presets.map((p) => {
              const verdict = verdictOf(p.roles, p.curses);
              const checked = set?.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={checked}
                  className={checked ? 'role-preset chosen' : 'role-preset'}
                  disabled={
                    !online || !!pending || !!game.customRoleDistribution
                  }
                  onClick={() => void choose(p.id)}
                >
                  <strong>{p.name}</strong>
                  {verdict?.verdict && (
                    <small data-verdict={verdict.verdict}>
                      {verdict.verdict}
                      {verdict.lean !== null && ` (${signed(verdict.lean)})`}
                    </small>
                  )}
                </button>
              );
            })}
          </fieldset>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {set && (
        <section className="role-set" aria-label="Role set">
          <h3>
            Role set
            {chosen ? `: ${chosen.name}` : set.preset ? '' : ' (edited)'}
          </h3>
          <p className="muted">
            {placed} of {set.roles.length} roles on seats
            {set.roles.length !== players
              ? ` · ${players} players are seated`
              : ''}
            {setStrength?.verdict
              ? ` · ${setStrength.verdict}${setStrength.lean !== null ? ` (${signed(setStrength.lean)})` : ''}`
              : ''}
          </p>
          <ul className="role-set-list">
            {set.roles.map((id) => {
              const seat = seatOf(id);
              return (
                <li key={id}>
                  <span>{role(id)?.name ?? id}</span>
                  <small>
                    {seat
                      ? `Seat ${seat.seat} · ${seat.name}`
                      : 'Not on a seat'}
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
          {onEdit && (
            <button type="button" className="secondary" onClick={onEdit}>
              Edit role set
            </button>
          )}
        </section>
      )}
    </section>
  );
}
