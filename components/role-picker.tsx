'use client';
import { RoleAbility, RoleName } from '@/components/role-text';
import { useTableActions, useTableOnline } from '@/hooks/use-table-actions';
import { useState } from 'react';
import {
  scriptRoles,
  role,
  CURSES,
  TEAM_ORDER,
  TEAM_NAMES,
  type Team,
} from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import { RoleIcon } from './role-icon';
import { RoleStrength } from './strength-pips';
import { TeamStrength } from './team-strength';
export function RolePicker({
  game,
  refresh,
}: {
  game: GameView;
  refresh: () => Promise<void>;
}) {
  const actionFetch = useTableActions();
  const online = useTableOnline();
  const hms = game.script === 'holyMoonStars';
  // FEAR-64: in Horrors of Fearville this edits the role set (a preset's or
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
  const atheist = hms && selected.includes('atheist');
  const extra = hms && selected.includes('moonshiner') ? 1 : 0;
  const expected: Record<Team, number> | null = !counts
    ? null
    : game.customRoleDistribution
      ? counts
      : atheist
        ? {
            ...counts,
            townsfolk: game.players.length - counts.outsider,
            minion: 0,
            demon: 0,
          }
        : {
            ...counts,
            townsfolk: counts.townsfolk - extra,
            outsider: counts.outsider + extra,
          };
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
          : 'Tap characters and curses to build the role set, or start from a preset in Session setup. Save it, then place each role on a seat or press Shuffle onto seats.'}
      </p>
      <p>
        <strong>
          {selected.length} / {game.players.length} selected
        </strong>
        {atheist
          ? ' · Atheist: every player is good'
          : extra > 0
            ? ' · Moonshiner: one Villager becomes a Fool, and every Fool is drunk'
            : ''}
      </p>
      {!counts && <p>Join 5–18 players to deal a balanced setup.</p>}
      {teams.map((team) => (
        <section key={team}>
          <h3>
            {TEAM_NAMES[team]} ·{' '}
            {selected.filter((id) => role(id)?.team === team).length}
            {expected ? ` / ${expected[team]}` : ''}
          </h3>
          <div className="role-pick-grid">
            {ROLES.filter((r) => r.team === team).map((r) => (
              <article key={r.id} className="role-pick-card">
                <button
                  className={
                    selected.includes(r.id) ? 'role-pick chosen' : 'role-pick'
                  }
                  aria-pressed={selected.includes(r.id)}
                  disabled={busy}
                  onClick={() =>
                    setSelected((old) =>
                      old.includes(r.id)
                        ? old.filter((id) => id !== r.id)
                        : [...old, r.id],
                    )
                  }
                >
                  <RoleIcon role={r.id} />
                  <strong>
                    <RoleName id={r.id} fallback={r.name} />
                  </strong>
                </button>
                {/* FEAR-63: the picker is Storyteller-only (Seats tab). */}
                {game.host && <RoleStrength id={r.id} script={game.script} />}
                <small>
                  <RoleAbility id={r.id} fallback={r.description} />
                </small>
              </article>
            ))}
          </div>
        </section>
      ))}
      {!hms && (
        <section>
          <h3>
            Curses to place · {curses.length}
            {game.cursedCount !== null ? ` / ${game.cursedCount}` : ''}
          </h3>
          <div className="role-pick-grid">
            {CURSES.map((k) => (
              <button
                key={k.id}
                type="button"
                className={
                  curses.includes(k.id) ? 'role-pick chosen' : 'role-pick'
                }
                aria-pressed={curses.includes(k.id)}
                disabled={busy}
                onClick={() =>
                  setCurses((old) =>
                    old.includes(k.id)
                      ? old.filter((id) => id !== k.id)
                      : [...old, k.id],
                  )
                }
              >
                <strong>{k.name} curse</strong>
              </button>
            ))}
          </div>
        </section>
      )}
      {game.host && (
        <TeamStrength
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
