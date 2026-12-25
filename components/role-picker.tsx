'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { useState } from 'react';
import {
  scriptRoles,
  playerRange,
  isHorrorsScript,
  role,
  CURSES,
  TEAM_ORDER,
  TEAM_NAMES,
  type Team,
} from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { RoleButton } from './role-button';
import { BalanceCard } from './balance-card';
export function RolePicker({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  // In every script this edits the role set (a preset's, Randomize's or
  // the Storyteller's own) and the curses to place; it never deals roles.
  const [selected, setSelected] = useState<string[]>(
    () =>
      game.roleSet?.roles ||
      game.players.map((p) => p.role).filter((r): r is string => !!r),
  );
  const [curses, setCurses] = useState<string[]>(
    () => game.roleSet?.curses || [],
  );
  const [pendingAction, setBusy] = useState(false);
  const busy = pendingAction || !online;
  const [error, setError] = useState('');
  const counts = game.roleDistribution;
  const ROLES = scriptRoles(game.script);
  const expected: Record<Team, number> | null = counts;
  const teams = TEAM_ORDER.filter((t) => ROLES.some((r) => r.team === t));
  // Divine Celestials has no presets: its role set is built here or drawn
  // with Randomize.
  const presets = isHorrorsScript(game.script);
  return (
    <section className="panel role-picker">
      <h2>Role set</h2>
      <p>
        {presets
          ? 'Tap characters and curses to build the role set, or start from a preset or Randomize above. Save it, then place each role on a seat in the Seats step.'
          : 'Tap characters and curses to build the role set, or start from Randomize above. Save it, then place each role on a seat in the Seats step.'}
      </p>
      <p className="role-picker-count">
        <strong>
          <span className="figure">
            {selected.length} / {game.players.length}
          </span>{' '}
          selected
        </strong>
      </p>
      {!counts && (
        <p>Join {playerRange(game.script)} players to deal a balanced setup.</p>
      )}
      {game.host && (
        <BalanceCard
          script={game.script}
          players={game.players.length}
          roles={selected}
          curses={curses}
        />
      )}
      {teams.map((team) => (
        <section key={team}>
          <h3>
            {TEAM_NAMES[team]} ·{' '}
            {selected.filter((id) => role(id)?.team === team).length}
            {expected ? ` / ${expected[team]}` : ''}
          </h3>
          {/* The picker is Storyteller-only (the Setup tab's Roles step). */}
          <fieldset className="role-grid">
            <legend className="sr-only">{TEAM_NAMES[team]}</legend>
            {ROLES.filter((r) => r.team === team).map((r) => (
              <RoleButton
                key={r.id}
                id={r.id}
                script={game.script}
                selected={selected.includes(r.id)}
                disabled={busy}
                onSelect={() =>
                  setSelected((old) =>
                    old.includes(r.id)
                      ? old.filter((id) => id !== r.id)
                      : [...old, r.id],
                  )
                }
              />
            ))}
          </fieldset>
        </section>
      ))}
      <section>
        <h3>
          Curses to place · {curses.length}
          {game.cursedCount !== null ? ` / ${game.cursedCount}` : ''}
        </h3>
        <fieldset className="role-grid">
          <legend className="sr-only">Curses</legend>
          {CURSES.map((k) => (
            <RoleButton
              key={k.id}
              id={k.id}
              curse
              script={game.script}
              selected={curses.includes(k.id)}
              disabled={busy}
              onSelect={() =>
                setCurses((old) =>
                  old.includes(k.id)
                    ? old.filter((id) => id !== k.id)
                    : [...old, k.id],
                )
              }
            />
          ))}
        </fieldset>
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        className="primary"
        disabled={
          !selected.length || selected.length > game.players.length || busy
        }
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const r = await actionFetch('/api/game', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'setRoleSet',
                roles: selected,
                curses,
                version: game.version,
              }),
            });
            const d = (await r.json()) as { error?: string };
            if (!r.ok) throw Error(d.error || 'Could not save the role set.');
            await refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Saving…' : 'Save role set'}
      </button>
    </section>
  );
}
