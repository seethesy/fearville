'use client';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { useState } from 'react';
import {
  scriptRoles,
  playerRange,
  isCelestialsScript,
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
  // Divine Celestials (both versions) still deals at random.
  const hms = isCelestialsScript(game.script);
  // In Horrors of Fearville this edits the role set (a preset's or
  // the Storyteller's own) and the curses to place; it never deals roles.
  const [selected, setSelected] = useState<string[]>(
    () =>
      (!hms && game.roleSet?.roles) ||
      game.players.map((p) => p.role).filter((r): r is string => !!r),
  );
  const [curses, setCurses] = useState<string[]>(
    () => (!hms && game.roleSet?.curses) || [],
  );
  const [pendingAction, setBusy] = useState(false);
  const busy = pendingAction || !online;
  const [error, setError] = useState('');
  const counts = game.roleDistribution;
  const ROLES = scriptRoles(game.script);
  const expected: Record<Team, number> | null = counts;
  const teams = TEAM_ORDER.filter((t) => ROLES.some((r) => r.team === t));
  const valid =
    expected &&
    selected.length === game.players.length &&
    TEAM_ORDER.every(
      (team) =>
        selected.filter((id) => role(id)?.team === team).length ===
        expected[team],
    );
  return (
    <section className="panel role-picker">
      <h2>{hms ? 'Choose this game’s characters' : 'Role set'}</h2>
      <p>
        {hms
          ? 'Tap characters to include them, then deal them randomly to players. You can still edit individual assignments afterward.'
          : 'Tap characters and curses to build the role set, or start from a preset or Randomize above. Save it, then place each role on a seat in the Seats step.'}
      </p>
      <p>
        <strong>
          {selected.length} / {game.players.length} selected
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
          curses={
            hms
              ? game.players.flatMap((p) => (p.curse ? [p.curse] : []))
              : curses
          }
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
      {!hms && (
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
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        className="primary"
        disabled={
          (hms
            ? !valid
            : !selected.length || selected.length > game.players.length) || busy
        }
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const r = await actionFetch('/api/game', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                hms
                  ? {
                      action: 'randomAssign',
                      roles: selected,
                      version: game.version,
                    }
                  : {
                      action: 'setRoleSet',
                      roles: selected,
                      curses,
                      version: game.version,
                    },
              ),
            });
            const d = (await r.json()) as { error?: string };
            if (!r.ok)
              throw Error(
                d.error ||
                  (hms
                    ? 'Could not deal roles.'
                    : 'Could not save the role set.'),
              );
            await refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Try again.');
          } finally {
            setBusy(false);
          }
        }}
      >
        {hms
          ? busy
            ? 'Dealing…'
            : 'Deal selected characters'
          : busy
            ? 'Saving…'
            : 'Save role set'}
      </button>
    </section>
  );
}
